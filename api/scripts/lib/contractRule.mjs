import { stripComments } from '../../../packages/agent-tools/src/scan/stripComments.mjs';
const API_SCHEMA = 'api/src/openapi/schema.ts';
const RUNTIME_CONTRACT = 'agent-runtime/src/infra/api-contract.ts';

const MIRRORED = [
  ['AgentHostRegistration', 'AgentNodeRegistration'],
  ['HeartbeatPayload', 'HeartbeatPayload'],
  ['RemoteTaskPayload', 'RemoteTaskPayload'],
  ['TelemetrySpan', 'TelemetrySpan'],
  ['DirectorySyncPayload', 'DirectorySyncPayload'],
  ['TaskAssignMessage', 'TaskAssignMessage'],
  ['TaskBroadcastMessage', 'TaskBroadcastMessage'],
  ['ApprovalDecisionMessage', 'ApprovalDecisionMessage'],
  ['FleetEntry', 'FleetEntry'],
  ['WorkflowGraphNode', 'WorkflowGraphNode'],
  ['WorkflowGraphEdge', 'WorkflowGraphEdge'],
  ['WorkflowGraph', 'WorkflowGraph'],
  ['TeamMemoryEntry', 'TeamMemoryEntry'],
  ['ContextBundleResponse', 'ContextBundleResponse'],
];

/** The declared vocabulary difference, applied to both sides before comparing. */
function normalizeVocabulary(text) {
  return text.replace(/AgentNode/g, 'AgentHost').replace(/agentNode/g, 'agentHost');
}

/**
 * Collapse a member's type to a comparable form: one line, single-quoted string
 * literals, no incidental spacing. `type: "task.assign"` and `type: 'task.assign'`
 * are the same contract; only the members and their types are the contract.
 */
function normalizeType(type) {
  return type
    .replace(/"/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}<>|;,])\s*/g, '$1')
    .replace(/;+\}/g, '}')
    .replace(/\{/g, '{ ')
    .replace(/\}/g, ' }')
    .trim();
}

/**
 * Split an interface body into `name: type` members at DEPTH ZERO, so a nested
 * object member (`metadata?: { source?: string; … }`) stays one member rather
 * than being shredded into its own fields.
 */
function splitMembers(body) {
  const members = [];
  let depth = 0;
  let current = '';
  for (const char of body) {
    if (char === '{' || char === '(' || char === '[' || char === '<') depth += 1;
    if (char === '}' || char === ')' || char === ']' || char === '>') depth -= 1;
    if ((char === ';' || char === ',' || char === '\n') && depth === 0) {
      if (current.trim()) members.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim()) members.push(current.trim());
  return members;
}

/** `{ [interfaceName]: Map<memberName, normalizedType> }` for one contract file. */
function parseInterfaces(text) {
  const source = normalizeVocabulary(stripComments(text));
  const out = new Map();
  const header = /export\s+interface\s+([A-Za-z0-9_]+)\s*\{/g;
  let match;
  while ((match = header.exec(source)) !== null) {
    let depth = 1;
    let index = header.lastIndex;
    while (index < source.length && depth > 0) {
      if (source[index] === '{') depth += 1;
      if (source[index] === '}') depth -= 1;
      index += 1;
    }
    const members = new Map();
    for (const member of splitMembers(source.slice(header.lastIndex, index - 1))) {
      const colon = member.indexOf(':');
      if (colon <= 0) continue;
      members.set(member.slice(0, colon).trim(), normalizeType(member.slice(colon + 1)));
    }
    out.set(match[1], members);
    header.lastIndex = index;
  }
  return out;
}

function check(texts) {
  if (!texts.has(RUNTIME_CONTRACT)) return [];
  const apiSide = parseInterfaces(texts.get(API_SCHEMA));
  const runtimeSide = parseInterfaces(texts.get(RUNTIME_CONTRACT));
  const problems = [];

  for (const [apiName, runtimeName] of MIRRORED) {
    // After normalizeVocabulary, `AgentNodeRegistration` IS `AgentHostRegistration`.
    const runtimeKey = normalizeVocabulary(runtimeName);
    const apiMembers = apiSide.get(normalizeVocabulary(apiName));
    const runtimeMembers = runtimeSide.get(runtimeKey);

    if (!apiMembers) {
      problems.push(`${apiName}: declared mirrored, but not exported from src/openapi/schema.ts.`);
      continue;
    }
    if (!runtimeMembers) {
      problems.push(`${runtimeName}: declared mirrored, but not exported from agent-runtime/src/infra/api-contract.ts.`);
      continue;
    }

    for (const [member, type] of apiMembers) {
      if (!runtimeMembers.has(member)) {
        problems.push(`${apiName}.${member}: declared in the api, missing from agent-runtime's ${runtimeName}.`);
      } else if (runtimeMembers.get(member) !== type) {
        problems.push(
          `${apiName}.${member}: type differs — api \`${type}\`, agent-runtime \`${runtimeMembers.get(member)}\`.`,
        );
      }
    }
    for (const member of runtimeMembers.keys()) {
      if (!apiMembers.has(member)) {
        problems.push(`${runtimeName}.${member}: declared in agent-runtime, missing from the api's ${apiName}.`);
      }
    }
  }
  return problems.map(message => ({ file: RUNTIME_CONTRACT, line: 1, message }));
}

export const contractRule = {
  id: 'check:api-contract-mirror', scope: 'repo', targets: ['api/src', 'agent-runtime/src'], whole: true,
  accepts: file => file === API_SCHEMA || file === RUNTIME_CONTRACT,
  ready: texts => texts.has(API_SCHEMA), run: check,
};
