/**
 * check:one-execution — PRD 35 §3.3, ENFORCED with an empty allowlist.
 *
 * The whole point of the one-agent-one-kernel split is that `runAgent` (`packages/agent-run/src/runAgent.ts`) is the ONLY thing that
 * drives `runAgentLoop` (`@builderforce/agent-loop`), and `packages/agent-run` the only place run policy is composed. §3.3's
 * done-check: nothing outside `packages/agent-run` imports `runAgentLoop` or any `policy/*` module. This guard scans every project's
 * source for both.
 *
 * It reads the AST, not text, so it sees every way a module is reached and none that only look like one: `import … from`, `import type`,
 * `export * from`, `export { runAgentLoop } from`, `import x = require()`, a dynamic `import()`, a `require()`, a relative path that walks
 * into `packages/agent-loop` or `packages/agent-run/src/policy`, and the compact `import{x}from'y'` spelling. A comment or a string
 * naming `runAgentLoop` is not an import. A module reached whole (`export *`, a namespace import, a dynamic import or a `require()` that
 * is not destructured into names that exclude `runAgentLoop`) counts as importing it, because it carries `runAgentLoop` with it.
 * Test files are excluded (a test drives the loop directly), as is the kernel's own package. Inside `packages/agent-run` the rule is
 * tighter: only `src/runAgent.ts` reaches the kernel's loop; any other file there is a second driver.
 *
 * A second rule closes the front door: outside `packages/agent-run`, a NON-test source file that imports the VALUE `runAgent` from
 * `@builderforce/agent-run` (by name, namespace, dynamic import, `require()` or a relative walk into the package) is a violation - a
 * surface calls `openRun`, which composes its ports into ONE module set and then calls `runAgent`. A type-only import of
 * `RunAgentInput` or any other type is fine. Under `--enforce` (the manifest's mode) it fails.
 *
 * A third rule closes the surface door (PRD 51): a surface has ONE driver, `startRun` (brain-embedded), which composes the ports and calls
 * `openRun` itself. So a NON-test file under a web, Chrome or VS Code webview root may not import the VALUE `openRun` from `@builderforce/agent-run` nor
 * `startEngineRun` from brain-embedded (by name, namespace, dynamic import, `require()` or a relative walk) - a second driver is a second
 * ledger, budget, activity publisher and diagnostics. `startEngineRun` stays only for engines that are not the agent; those files are named
 * in ENGINE_ALLOWLIST with the reason. A stale allowlist entry fails too.
 *
 * A fourth rule closes the model door in agent-runtime (OWN-G011 / INF-G014): every model turn there goes through ONE OpenAI-wire client
 * (`nativeStreamSimple` / `gatewayModelTransport`, which serve bfi serve and the gateway alike). So a NON-test file under `agent-runtime/`
 * may not reach `node-llama-cpp` or the `ollama` client package, nor a module named `ollama-stream` / `llama-stream` (an in-process GGUF
 * engine or an Ollama-native client is a second model-dispatch stack), nor name Ollama's native chat path (`/api/chat`, `/api/generate`)
 * in a string - except the files in SECOND_STACK_ALLOWLIST, each with its reason. A stale allowlist entry fails too.
 *
 * It exits 1 on a kernel importer that is not in BASELINE, on any policy reach-in from outside the package, on a second kernel driver
 * inside `packages/agent-run`, and on a BASELINE entry whose file no longer imports the kernel (a slack entry would let a new
 * importer in at that path). BASELINE is empty (the Brain's old loop, its last importer, is deleted) and the checks manifest runs this guard with `--enforce`:
 * every importer fails.
 */
import { fileURLToPath } from 'node:url';
import { dirname, posix, resolve } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { collectModuleSources, toPosix } from './lib/moduleImports.mjs';
import { toolModelCalls } from './lib/toolModelCalls.mjs';
import { loadParser, moduleReaches } from './lib/oxcParse.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENFORCE = process.argv.includes('--enforce');

// Every project whose source could host a second loop or reach into the agent's policy.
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

/** Kernel importers allowed outside the one agent: none. */
const BASELINE = [];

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
const scanRoot = process.env.ONE_EXECUTION_ROOT ? resolve(process.env.ONE_EXECUTION_ROOT) : repoRoot;
const parse = loadParser(repoRoot);

/** Does `specifier`, imported by repo-relative `file`, name the kernel package (by package name, by alias path or by relative walk)? */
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
  return posix.normalize(posix.join(posix.dirname(file), specifier));
}

/** Does this reach bring `runAgentLoop` with it? Taken by name, or the whole module. A type-only import brings nothing at run time. */
const bringsKernel = (reach) => !reach.typeOnly && (reach.names === null || reach.names.includes(KERNEL_NAME));

/** Does this reach bring the VALUE `runAgent` with it? Taken by name, or the whole module. */
const bringsFrontDoor = (reach) => !reach.typeOnly && (reach.names === null || reach.names.includes(FRONT_DOOR_NAME));

/** Does this reach bring the VALUE `name` with it? Taken by name, or the whole module. */
const bringsValue = (reach, name) => !reach.typeOnly && (reach.names === null || reach.names.includes(name));

/** @type {{ file: string; kind: 'kernel-loop' | 'inner-loop' | 'policy' | 'run-agent' | 'surface-driver' | 'second-stack'; specifier: string }[]} */
const findings = [];
const toolCalls = [];
/** Surface files that import `startEngineRun` (allowlisted or not), so a stale ENGINE_ALLOWLIST entry is found. */
const engineImporters = new Set();
/** SECOND_STACK_ALLOWLIST files that still name the native path, so a stale entry is found. */
const secondStackNamers = new Set();
for (const root of ROOTS) {
  for (const absolute of collectModuleSources(resolve(scanRoot, root))) {
    const rel = toPosix(absolute).replace(toPosix(scanRoot) + '/', '');
    if (TEST_FILE.test(rel)) continue;
    const text = readFileSync(absolute, 'utf8');
    if (rel.startsWith(MODEL_STACK_ROOT)) {
      if (OLLAMA_NATIVE_PATH.test(text)) {
        if (SECOND_STACK_ALLOWLIST.has(rel)) secondStackNamers.add(rel);
        else findings.push({ file: rel, kind: 'second-stack', specifier: 'Ollama native chat path' });
      }
      if (text.includes('llama')) {
        for (const reach of moduleReaches(parse(rel, text))) {
          if (reachesSecondStack(reach, rel)) findings.push({ file: rel, kind: 'second-stack', specifier: reach.specifier });
        }
      }
    }
    // Cheap pre-filter: every route to the kernel or the policy names one of these in its specifier or its bindings.
    const checkTools = text.includes('tools');
    if (!checkTools && !text.includes('brain-embedded') && !text.includes('agent-loop') && !text.includes('agent-run') && !text.includes(KERNEL_NAME) && !text.includes(ENGINE_RUN_NAME)) continue;
    const parsed = parse(rel, text);
    if (checkTools) toolCalls.push(...toolModelCalls(rel, parsed));
    const reaches = moduleReaches(parsed);
    if (rel.startsWith(AGENT_RUN)) {
      // Inside the agent, policy imports are its own; only a second kernel driver counts.
      if (rel === THE_DRIVER) continue;
      for (const reach of reaches) if (isKernel(reach.specifier, rel) && bringsKernel(reach)) findings.push({ file: rel, kind: 'inner-loop', specifier: reach.specifier });
      continue;
    }
    if (OWN.some((own) => rel.startsWith(own))) continue;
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
}

const loopImporters = [...new Set(findings.filter((f) => f.kind === 'kernel-loop').map((f) => f.file))].sort();
const policyImporters = findings.filter((f) => f.kind === 'policy');
const runAgentImporters = [...new Set(findings.filter((f) => f.kind === 'run-agent').map((f) => f.file))].sort();
const surfaceDrivers = [...new Set(findings.filter((f) => f.kind === 'surface-driver').map((f) => f.file))].sort();
const staleEngineEntries = [...ENGINE_ALLOWLIST.keys()].filter((file) => !engineImporters.has(file));
const innerImporters = [...new Set(findings.filter((f) => f.kind === 'inner-loop').map((f) => f.file))].sort();
const secondStacks = findings.filter((f) => f.kind === 'second-stack');
// An entry is stale when its file still exists and no longer names the path (a fixture tree holds neither file).
const staleSecondStackEntries = [...SECOND_STACK_ALLOWLIST.keys()].filter((file) => existsSync(resolve(scanRoot, file)) && !secondStackNamers.has(file));
const extra = loopImporters.filter((file) => !BASELINE.includes(file));
const gone = BASELINE.filter((file) => !loopImporters.includes(file));

console.log(`check:one-execution (${ENFORCE ? 'enforce, empty allowlist' : 'ratchet'})`);
console.log(`  Importers of runAgentLoop outside @builderforce/agent-loop and @builderforce/agent-run (${loopImporters.length}):`);
for (const file of loopImporters) console.log(`    - ${file}${BASELINE.includes(file) ? '' : '   (NEW - not in BASELINE)'}`);
if (policyImporters.length > 0) {
  console.log(`  Imports of agent-run policy/* from outside the package (${policyImporters.length}) - never allowed:`);
  for (const f of policyImporters) console.log(`    + ${f.file} -> ${f.specifier}`);
}
if (innerImporters.length > 0) {
  console.log(`  Importers of runAgentLoop inside packages/agent-run other than ${THE_DRIVER} (${innerImporters.length}) - never allowed:`);
  for (const file of innerImporters) console.log(`    + ${file}`);
}
if (runAgentImporters.length > 0) {
  console.log(`  Importers of the value runAgent outside packages/agent-run (${runAgentImporters.length}) - call openRun instead${ENFORCE ? '' : ' (reported; fails under --enforce)'}:`);
  for (const file of runAgentImporters) console.log(`    + ${file}`);
}
if (surfaceDrivers.length > 0) {
  console.log(`  Surface files that import openRun or startEngineRun (${surfaceDrivers.length}) - a surface calls startRun (brain-embedded), never a driver of its own:`);
  for (const file of surfaceDrivers) console.log(`    + ${file}`);
}
if (staleEngineEntries.length > 0) {
  console.log(`  ENGINE_ALLOWLIST entries whose file no longer imports startEngineRun - drop them (${staleEngineEntries.length}):`);
  for (const file of staleEngineEntries) console.log(`    - ${file}`);
}
if (secondStacks.length > 0) {
  console.log(`  Second model-dispatch stacks in agent-runtime (${secondStacks.length}) - every model turn goes through the one OpenAI-wire client:`);
  for (const f of secondStacks) console.log(`    + ${f.file} -> ${f.specifier}`);
}
if (staleSecondStackEntries.length > 0) {
  console.log(`  SECOND_STACK_ALLOWLIST entries whose file no longer names the Ollama native path - drop them (${staleSecondStackEntries.length}):`);
  for (const file of staleSecondStackEntries) console.log(`    - ${file}`);
}
if (gone.length > 0) {
  console.log(`  Baseline entries whose file no longer imports the kernel - drop them from BASELINE (${gone.length}):`);
  for (const file of gone) console.log(`    - ${file}`);
}
console.log('  §3.3: the one execution path is runAgent (packages/agent-run/src/runAgent.ts).');

const kernelViolations = ENFORCE ? loopImporters.length : extra.length;
const frontDoorViolations = ENFORCE ? runAgentImporters.length : 0;
for (const {file, line, label} of toolCalls) console.log(`  + ${file}:${line} ${label} passes tools outside a registered model transport`);
const secondStackViolations = secondStacks.length + staleSecondStackEntries.length;
const violations = toolCalls.length + kernelViolations + frontDoorViolations + policyImporters.length + innerImporters.length + gone.length + surfaceDrivers.length + staleEngineEntries.length + secondStackViolations;
if (violations > 0) {
  console.log(`  FAIL ${violations} problem(s): ${toolCalls.length} unregistered tool calls, ${kernelViolations} kernel, ${frontDoorViolations} runAgent importer(s) (call openRun), ${policyImporters.length} policy reach-in, ${innerImporters.length} second driver in agent-run, ${surfaceDrivers.length} surface driver(s) (call startRun), ${staleEngineEntries.length} stale engine allowlist entr${staleEngineEntries.length === 1 ? 'y' : 'ies'}, ${gone.length} stale baseline entr${gone.length === 1 ? 'y' : 'ies'}, ${secondStackViolations} second model stack(s) or stale allowlist entr${secondStackViolations === 1 ? 'y' : 'ies'} in agent-runtime.`);
  process.exit(1);
}
console.log(`  PASS No importer outside the baseline (${loopImporters.length} of ${BASELINE.length} baseline file(s) remain).`);
process.exit(0);
