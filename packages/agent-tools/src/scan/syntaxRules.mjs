import { prepareProjects } from './projectRules.mjs';
import { executionRule } from '../../../../scripts/lib/executionRule.mjs';
import { dispatchRule } from '../../../../api/scripts/lib/dispatchRule.mjs';
import { walk, lineResolver, moduleReaches } from './estree.mjs';
import { RULES, RULE_DESCRIPTIONS, findSilentCatches } from './silentCatchRules.mjs';
import { registerRules } from './registry.mjs';

const EXEMPTIONS = {
  'console-only': [
    'api/src/application/observability/caughtErrorReporter.ts',
  ],
};

export const isExempt = (rule, relativePath) => EXEMPTIONS[rule]?.includes(relativePath) === true;

const isNamedMember = (node, name) =>
  node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier' && node.property.name === name;

const isReqJsonCall = (node) => node.type === 'CallExpression' && isNamedMember(node.callee, 'json') && isNamedMember(node.callee.object, 'req');

const isParseBodyCall = (node) => node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'parseBody';

/**
 * @param {import('./node/oxcParse.mjs').ParsedModule} parsed
 * @returns {number[]} 1-indexed lines of each raw read.
 */
export function findRawBodyReads(parsed) {
  /** @type {number[]} */
  const lines = [];
  walk(parsed.program, (node, ancestors) => {
    if (isReqJsonCall(node) && !ancestors.some(isParseBodyCall)) lines.push(parsed.lineOf(node.start));
  });
  return lines;
}

export const parsedRules = [executionRule, dispatchRule];
export const syntaxRules = registerRules([
  ...parsedRules,
  ...RULES.map(id => ({ id, scope: 'repo', message: RULE_DESCRIPTIONS[id] })),
  { id: 'check:unvalidated-bodies', scope: 'repo', message: 'Read request bodies with parseBody and a schema.' },
]);

export const catchTargets = ['api/src', 'frontend/src', 'agent-runtime/src', 'packages/brain-embedded/src'];

function catchCandidate(file, text) {
  return catchTargets.some(t => file.startsWith(t + '/')) && /\.tsx?$/.test(file) && !/\.(?:d|test|spec)\.tsx?$/.test(file) && /catch|reportCaughtError|\.json/.test(text);
}

export function syntaxCandidate(file, text) {
  return catchCandidate(file, text) || parsedRules.some(rule => rule.candidate(file, text));
}

/** Consume a single ESTree program and its original offsets. */
export function syntaxFindings(file, text, result) {
  const parsed = { program: result.program, comments: result.comments ?? [], text, lineOf: result.lineOf ?? lineResolver(text) };
  const sites = catchCandidate(file, text)
    ? findSilentCatches(parsed, file, isExempt) : [];
  for (const rule of parsedRules) if (rule.candidate(file, text)) {
    for (const hit of rule.inspect(file, parsed)) sites.push({ ...hit, rule: rule.id });
  }
  if (catchCandidate(file, text) && file.startsWith('api/src/') && file !== 'api/src/presentation/routes/requestBody.ts' && text.includes('.json')) {
    for (const line of findRawBodyReads(parsed)) sites.push({ file, line, rule: 'check:unvalidated-bodies' });
  }
  return sites.map(({ rule, line, message }) => ({
    analyzer: 'guard', ruleId: rule, severity: 'error', file, line,
    message: message ?? syntaxRules.find(r => r.id === rule).message, snippet: '',
  }));
}

/** Retain only compact facts, never a tree per file. */
export function syntaxCollector(texts, guards, graph, snapshot = texts, enabled = () => guards) {
  const projects = prepareProjects(snapshot, enabled);
  const pending = new Set();
  const imports = new Map();
  const findings = [];
  for (const [file, text] of texts) {
    if ((guards && syntaxCandidate(file, text)) ||
        (graph && /\.[cm]?[jt]sx?$/.test(file) && /import|require|export/.test(text))) pending.add(file);
  }
  for (const file of snapshot.keys()) if (projects.candidate(file)) pending.add(file);
  function consume(file, text, result) {
    if (!pending.delete(file)) return;
    projects.consume(file, { program: result.program, text, lineOf: result.lineOf ?? lineResolver(text) });
    if (!texts.has(file)) return;
    if (guards && syntaxCandidate(file, text)) {
      for (const row of syntaxFindings(file, text, result)) findings.push(row);
    }
    if (graph) imports.set(file, moduleReaches(result, true).map(site => site.specifier));
  }
  return { pending, imports, findings, consume, finish: projects.finish };
}
