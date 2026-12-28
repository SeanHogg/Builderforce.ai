import { walk } from '../../packages/agent-tools/src/scan/estree.mjs';

// Register exact repo paths. A surface cannot gain transport privileges by copying a filename.
const transports = new Set([
  'packages/brain-embedded/src/streamChatCompletion.ts',
  'packages/brain-embedded/src/localFirstTransport.ts',
  'packages/agent-run/src/gatewayModelTransport.ts',
  'agent-runtime/src/run/channelModel.ts',
  'packages/agent-env/src/relayModelTransport.ts',
  'api/src/application/runtime/cloudAgent/cloudLlmTurn/request.ts',
]);

function nameOf(node) {
  if (node?.type === 'MemberExpression') return nameOf(node.property);
  return node?.name ?? node?.value;
}

const modelCall = /^(?:model|llm|chat|complete|completion|chatComplete|chatCompletion|streamChatCompletion|callModel(?:Turn)?|modelTurn|askModel|invokeModel|generateText|streamText|generateContent|stream|callLlm|invokeLlm)$/i;
const endpoint = /\/(?:chat\/completions|responses|messages|generateContent)\b/;

/** Follow request literals, conditional spreads and local aliases. Do not confuse
 * a catalog on a run configuration with a model request carrying that catalog. */
export function toolModelCalls(file, parsed) {
  if (transports.has(file)) return [];
  const findings = [];
  const bindings = new WeakMap();
  walk(parsed.program, (node, parents) => {
    if (!['CallExpression', 'VariableDeclarator', 'ImportSpecifier'].includes(node.type)) return;
    const scopes = parents.filter(p => ['Program', 'BlockStatement'].includes(p.type));
    const scope = scopes.at(-1);
    if (!scope) return;
    const lookup = name => {
      for (let i = scopes.length - 1; i >= 0; i--) {
        const binding = bindings.get(scopes[i])?.get(name);
        if (binding) return binding;
      }
    };
    if (node.type === 'VariableDeclarator' || node.type === 'ImportSpecifier') {
      const name = node.local?.name ?? node.id?.name;
      const value = node.imported ?? node.init;
      if (name && value) {
        if (!bindings.has(scope)) bindings.set(scope, new Map());
        bindings.get(scope).set(name, value);
      }
      return;
    }
    if (node.type !== 'CallExpression') return;
    const callee = node.callee;
    const name = nameOf(callee);
    const alias = callee.type === 'Identifier' && lookup(name);
    const label = alias ? nameOf(alias) ?? name : name;
    const wire = /^(?:fetch|request|apiRequest|post)$/.test(label) && endpoint.test(parsed.text.slice(node.start, node.end));
    const sdk = label === 'create' && /\b(?:completions|responses|messages)\b/.test(parsed.text.slice(callee.start, callee.end));
    if (!wire && !sdk && !modelCall.test(label) && !modelCall.test(name)) return;
    const seen = new Set();
    function carriesTools(value) {
      if (!value || seen.has(value)) return false;
      seen.add(value);
      switch (value.type) {
        case 'Identifier': return carriesTools(lookup(value.name));
        case 'ObjectExpression': return value.properties.some(p => p.type === 'SpreadElement'
          ? carriesTools(p.argument) : nameOf(p.key) === 'tools' || (wire && nameOf(p.key) === 'body' && carriesTools(p.value)));
        case 'CallExpression': return nameOf(value.callee) === 'stringify' && carriesTools(value.arguments[0]);
        case 'ConditionalExpression': return carriesTools(value.consequent) || carriesTools(value.alternate);
        case 'LogicalExpression': return carriesTools(value.left) || carriesTools(value.right);
        case 'TSAsExpression': case 'TSSatisfiesExpression': case 'ParenthesizedExpression': return carriesTools(value.expression);
        default: return false;
      }
    }
    if (node.arguments.some(carriesTools)) findings.push({ file, line: parsed.lineOf(node.start), label });
  });
  return findings;
}
