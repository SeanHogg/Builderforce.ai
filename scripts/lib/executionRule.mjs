import { toolModelCalls } from './toolModelCalls.mjs';
import { moduleReaches } from '../../packages/agent-tools/src/scan/estree.mjs';
import { relativeModule } from '../../packages/agent-tools/src/scan/relativeModule.mjs';

const ROOTS = [
  'packages', 'api/src', 'api/container', 'api/scripts',
  'agent-runtime/src', 'agent-runtime/extensions', 'agent-runtime/packages', 'agent-runtime/ui',
  'clients/vscode/src', 'clients/vscode/webview/src', 'clients/vscode/harness', 'clients/chrome/src', 'frontend/src',
];
const OWN = ['packages/agent-loop/', 'packages/agent-run/'];
const AGENT_RUN = 'packages/agent-run/';
/** The ONE file inside the agent that drives the kernel. */
const THE_DRIVER = 'packages/agent-run/src/runAgent.ts';
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const KERNEL_NAME = 'runAgentLoop';
const FRONT_DOOR_NAME = 'runAgent';



const SURFACE_ROOTS = ['frontend/src/', 'clients/chrome/src/', 'clients/vscode/webview/src/'];
const OPEN_RUN_NAME = 'openRun';
const ENGINE_RUN_NAME = 'startEngineRun';

/**
 * Frontend files allowed to drive a NON-agent engine through `startEngineRun` (path -> why). Empty: the canvas Brain was the only
 * frontend caller and it runs on the shared `startRun`. Add a line here only for an engine that is not the agent (a local ACP agent).
 */
const ENGINE_ALLOWLIST = new Map([]);

/** The project whose model turns all go through the one OpenAI-wire client (the fourth rule). */
const MODEL_STACK_ROOT = 'agent-runtime/';
/** Packages that ARE a second model-dispatch stack: an in-process GGUF engine, an Ollama-native client. */
const SECOND_STACK_PACKAGES = new Set(['node-llama-cpp', 'ollama']);
/** A module named after a second stack (the deleted `ollama-stream.ts` / `llama-stream.ts`), reached by any path. */
const SECOND_STACK_MODULE = /(^|\/)(ollama|llama)-stream(\.[cm]?[jt]s)?$/;
/** Ollama's native chat paths, named in a string literal. */
const OLLAMA_NATIVE_PATH = /(['"`])[^'"`\n]*\/api\/(chat|generate)\b/;

/** agent-runtime files allowed to name Ollama's native chat path (path -> why). */
const SECOND_STACK_ALLOWLIST = new Map([
  ['agent-runtime/src/infra/host-egress.ts', 'the egress allow-path for the cloud relay to a local daemon; it permits a URL, it calls no model'],
]);

/** Does this reach bring a second model-dispatch stack in? */
function reachesSecondStack(reach, file) {
  if (reach.typeOnly) return false;
  const pkg = reach.specifier.startsWith('@') ? reach.specifier.split('/').slice(0, 2).join('/') : reach.specifier.split('/')[0];
  return SECOND_STACK_PACKAGES.has(pkg) || SECOND_STACK_MODULE.test(resolveTarget(reach.specifier, file));
}

// ONE_EXECUTION_ROOT points the scan at a fixture tree (the rule's tests); the parser always comes from the real repo.
function isKernel(specifier, file) {
  if (specifier === '@builderforce/agent-loop' || specifier.startsWith('@builderforce/agent-loop/')) return true;
  return /(^|\/)packages\/agent-loop(\/|$)/.test(resolveTarget(specifier, file));
}

/** Does it name a `policy/*` module of the agent (by package subpath, alias path or relative walk)? */
function reachesPolicy(specifier, file) {
  if (/^@builderforce\/agent-run\/.*\bpolicy\b/.test(specifier)) return true;
  return /(^|\/)agent-run\/src\/policy(\/|$)/.test(resolveTarget(specifier, file));
}

/**
 * Does it name an engine entry of the agent package (by package name, or by a relative walk into any module directly under its `src`:
 * index, runAgent, openRun, startEngineRun, ...)? `src/policy/*` is not an entry; `reachesPolicy` owns it.
 */
function isAgentRunEntry(specifier, file) {
  if (specifier === '@builderforce/agent-run') return true;
  return /(^|\/)packages\/agent-run\/src\/(?!policy(\/|$))[^/]+$/.test(resolveTarget(specifier, file));
}

/** Does it name brain-embedded (by package name, alias or a relative walk into its source)? */
function isBrainEmbedded(specifier, file) {
  if (specifier === '@seanhogg/builderforce-brain-embedded' || specifier.startsWith('@seanhogg/builderforce-brain-embedded/')) return true;
  return /(^|\/)brain-embedded(\/|$)/.test(resolveTarget(specifier, file));
}

/** A relative specifier made repo-relative, so `../../../packages/agent-loop/src/loop` and `@x/../packages/…` read the same. */
function resolveTarget(specifier, file) {
  if (!specifier.startsWith('.')) return specifier;
  return relativeModule(file, specifier) ?? specifier;
}

/** Does this reach bring `runAgentLoop` with it? Taken by name, or the whole module. A type-only import brings nothing at run time. */
const bringsKernel = (reach) => !reach.typeOnly && (reach.names === null || reach.names.includes(KERNEL_NAME));

/** Does this reach bring the VALUE `runAgent` with it? Taken by name, or the whole module. */
const bringsFrontDoor = (reach) => !reach.typeOnly && (reach.names === null || reach.names.includes(FRONT_DOOR_NAME));

/** Does this reach bring the VALUE `name` with it? Taken by name, or the whole module. */
const bringsValue = (reach, name) => !reach.typeOnly && (reach.names === null || reach.names.includes(name));


export const executionRule = {
  id: 'check:one-execution', scope: 'repo', targets: ROOTS, message: 'Use the shared agent driver.',
  candidate: (file, text) => ROOTS.some(root => file.startsWith(root + '/')) && !TEST_FILE.test(file)
    && /\.[cm]?[jt]sx?$/.test(file) && (SECOND_STACK_ALLOWLIST.has(file) || /tools|brain-embedded|agent-loop|agent-run|runAgentLoop|startEngineRun|llama|\/api\/(chat|generate)/.test(text)),
  inspect: inspectExecution,
};

function inspectExecution(rel, parsed) {
  const text = parsed.text;
  const findings = [];
  const toolCalls = [];
  const engineImporters = new Set();
  const secondStackNamers = new Set();
  const reaches = moduleReaches(parsed);
  function inspect() {
    if (rel.startsWith(MODEL_STACK_ROOT)) {
      if (OLLAMA_NATIVE_PATH.test(text)) {
        if (SECOND_STACK_ALLOWLIST.has(rel)) secondStackNamers.add(rel);
        else findings.push({ file: rel, kind: 'second-stack', specifier: 'Ollama native chat path' });
      }
      if (text.includes('llama')) {
        for (const reach of reaches) {
          if (reachesSecondStack(reach, rel)) findings.push({ file: rel, kind: 'second-stack', specifier: reach.specifier });
        }
      }
    }
    // Cheap pre-filter: every route to the kernel or the policy names one of these in its specifier or its bindings.
    const checkTools = text.includes('tools');
    if (!checkTools && !text.includes('brain-embedded') && !text.includes('agent-loop') && !text.includes('agent-run') && !text.includes(KERNEL_NAME) && !text.includes(ENGINE_RUN_NAME)) return;
    if (checkTools) toolCalls.push(...toolModelCalls(rel, parsed));
    if (rel.startsWith(AGENT_RUN)) {
      // Inside the agent, policy imports are its own; only a second kernel driver counts.
      if (rel === THE_DRIVER) return;
      for (const reach of reaches) if (isKernel(reach.specifier, rel) && bringsKernel(reach)) findings.push({ file: rel, kind: 'inner-loop', specifier: reach.specifier });
      return;
    }
    if (OWN.some((own) => rel.startsWith(own))) return;
    if (SURFACE_ROOTS.some(root => rel.startsWith(root))) {
      for (const reach of reaches) {
        const opensRun = isAgentRunEntry(reach.specifier, rel) && bringsValue(reach, OPEN_RUN_NAME);
        const startsEngine = isBrainEmbedded(reach.specifier, rel) && bringsValue(reach, ENGINE_RUN_NAME);
        if (startsEngine) engineImporters.add(rel);
        if ((opensRun || startsEngine) && !ENGINE_ALLOWLIST.has(rel)) findings.push({ file: rel, kind: 'surface-driver', specifier: reach.specifier });
      }
    }
    for (const reach of reaches) {
      if (isKernel(reach.specifier, rel) && bringsKernel(reach)) findings.push({ file: rel, kind: 'kernel-loop', specifier: reach.specifier });
      else if (isAgentRunEntry(reach.specifier, rel) && bringsFrontDoor(reach)) findings.push({ file: rel, kind: 'run-agent', specifier: reach.specifier });
      else if (!reach.typeOnly && reachesPolicy(reach.specifier, rel)) findings.push({ file: rel, kind: 'policy', specifier: reach.specifier });
    }
  }
  inspect();
  const rows = findings.map(({ kind, specifier }) => ({
    line: parsed.lineOf(Math.max(0, text.indexOf(specifier))),
    message: (kind === 'second-stack' ? 'Second model-dispatch stack' : kind) + ' ' + rel + ' -> ' + specifier,
    kind,
  }));
  if (SECOND_STACK_ALLOWLIST.has(rel) && !secondStackNamers.has(rel)) {
    rows.push({ line: 1, message: 'Stale SECOND_STACK_ALLOWLIST entries ' + rel });
  }
  if (ENGINE_ALLOWLIST.has(rel) && !engineImporters.has(rel)) rows.push({ line: 1, message: 'Stale engine exemption ' + rel });
  for (const call of toolCalls) rows.push({ line: call.line, message: call.label + ' passes tools outside a registered transport.' });
  return rows;
}
