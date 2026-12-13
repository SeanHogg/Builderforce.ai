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
 * `openRun` itself. So a NON-test file under `frontend/src` may not import the VALUE `openRun` from `@builderforce/agent-run` nor
 * `startEngineRun` from brain-embedded (by name, namespace, dynamic import, `require()` or a relative walk) - a second driver is a second
 * ledger, budget, activity publisher and diagnostics. `startEngineRun` stays only for engines that are not the agent; those files are named
 * in ENGINE_ALLOWLIST with the reason. A stale allowlist entry fails too.
 *
 * It exits 1 on a kernel importer that is not in BASELINE, on any policy reach-in from outside the package, on a second kernel driver
 * inside `packages/agent-run`, and on a BASELINE entry whose file no longer imports the kernel (a slack entry would let a new
 * importer in at that path). BASELINE is empty (the Brain's old loop, its last importer, is deleted) and the checks manifest runs this guard with `--enforce`:
 * every importer fails.
 */
import { fileURLToPath } from 'node:url';
import { dirname, posix, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { collectModuleSources, loadTypeScript, toPosix } from './lib/moduleImports.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENFORCE = process.argv.includes('--enforce');

// Every project whose source could host a second loop or reach into the agent's policy.
const ROOTS = [
  'packages', 'brain-embedded/src', 'api/src', 'api/container', 'api/scripts',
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

const SURFACE_ROOT = 'frontend/src/';
const OPEN_RUN_NAME = 'openRun';
const ENGINE_RUN_NAME = 'startEngineRun';

/**
 * Frontend files allowed to drive a NON-agent engine through `startEngineRun` (path -> why). Empty: the canvas Brain was the only
 * frontend caller and it runs on the shared `startRun`. Add a line here only for an engine that is not the agent (a local ACP agent).
 */
const ENGINE_ALLOWLIST = new Map([]);

// ONE_EXECUTION_ROOT points the scan at a fixture tree (the rule's tests); the compiler always comes from the real repo.
const scanRoot = process.env.ONE_EXECUTION_ROOT ? resolve(process.env.ONE_EXECUTION_ROOT) : repoRoot;
const ts = loadTypeScript(repoRoot);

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

/** The names a destructuring pattern takes from a module, or null when the module is not destructured into names. */
function destructuredNames(node) {
  // `const { a, b } = await import('x')` / `= require('x')`: the call's parent chain is [await] -> VariableDeclaration.
  let parent = node.parent;
  if (parent && ts.isAwaitExpression(parent)) parent = parent.parent;
  if (parent && ts.isVariableDeclaration(parent) && ts.isObjectBindingPattern(parent.name)) {
    return parent.name.elements.map((e) => (e.propertyName ?? e.name).getText());
  }
  return null;
}

/**
 * Every module reach in one file: `{ specifier, names }`, where `names` is the list of names taken from the module, or null when the
 * whole module is taken (a namespace import, `export *`, a require or a dynamic import not destructured).
 */
function moduleReaches(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, /\.tsx$/.test(file) ? ts.ScriptKind.TSX : /\.[cm]?js$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS);
  const reaches = [];
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteralLike(node.moduleSpecifier)) {
      const clause = node.importClause;
      let names = [];
      if (clause?.name) names.push('default');
      const bindings = clause?.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings)) names = null;
      else if (bindings && ts.isNamedImports(bindings)) names.push(...bindings.elements.map((e) => (e.propertyName ?? e.name).text));
      reaches.push({ specifier: node.moduleSpecifier.text, names, typeOnly: clause?.isTypeOnly === true });
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
      const clause = node.exportClause;
      const names = clause && ts.isNamedExports(clause) ? clause.elements.map((e) => (e.propertyName ?? e.name).text) : null;
      reaches.push({ specifier: node.moduleSpecifier.text, names, typeOnly: node.isTypeOnly === true });
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference) && ts.isStringLiteralLike(node.moduleReference.expression)) {
      reaches.push({ specifier: node.moduleReference.expression.text, names: null, typeOnly: node.isTypeOnly === true });
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const dynamic = callee.kind === ts.SyntaxKind.ImportKeyword;
      const required = ts.isIdentifier(callee) && callee.text === 'require';
      const arg = node.arguments[0];
      if ((dynamic || required) && arg && ts.isStringLiteralLike(arg)) reaches.push({ specifier: arg.text, names: destructuredNames(node), typeOnly: false });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return reaches;
}

/** Does this reach bring `runAgentLoop` with it? Taken by name, or the whole module. A type-only import brings nothing at run time. */
const bringsKernel = (reach) => !reach.typeOnly && (reach.names === null || reach.names.includes(KERNEL_NAME));

/** Does this reach bring the VALUE `runAgent` with it? Taken by name, or the whole module. */
const bringsFrontDoor = (reach) => !reach.typeOnly && (reach.names === null || reach.names.includes(FRONT_DOOR_NAME));

/** Does this reach bring the VALUE `name` with it? Taken by name, or the whole module. */
const bringsValue = (reach, name) => !reach.typeOnly && (reach.names === null || reach.names.includes(name));

/** @type {{ file: string; kind: 'kernel-loop' | 'inner-loop' | 'policy' | 'run-agent' | 'surface-driver'; specifier: string }[]} */
const findings = [];
/** Frontend files that import `startEngineRun` (allowlisted or not), so a stale ENGINE_ALLOWLIST entry is found. */
const engineImporters = new Set();
for (const root of ROOTS) {
  for (const absolute of collectModuleSources(resolve(scanRoot, root))) {
    const rel = toPosix(absolute).replace(toPosix(scanRoot) + '/', '');
    if (TEST_FILE.test(rel)) continue;
    const text = readFileSync(absolute, 'utf8');
    // Cheap pre-filter: every route to the kernel or the policy names one of these in its specifier or its bindings.
    if (!text.includes('agent-loop') && !text.includes('agent-run') && !text.includes(KERNEL_NAME) && !text.includes(ENGINE_RUN_NAME)) continue;
    const reaches = moduleReaches(rel, text);
    if (rel.startsWith(AGENT_RUN)) {
      // Inside the agent, policy imports are its own; only a second kernel driver counts.
      if (rel === THE_DRIVER) continue;
      for (const reach of reaches) if (isKernel(reach.specifier, rel) && bringsKernel(reach)) findings.push({ file: rel, kind: 'inner-loop', specifier: reach.specifier });
      continue;
    }
    if (OWN.some((own) => rel.startsWith(own))) continue;
    if (rel.startsWith(SURFACE_ROOT)) {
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
  console.log(`  Frontend files that import openRun or startEngineRun (${surfaceDrivers.length}) - a surface calls startRun (brain-embedded), never a driver of its own:`);
  for (const file of surfaceDrivers) console.log(`    + ${file}`);
}
if (staleEngineEntries.length > 0) {
  console.log(`  ENGINE_ALLOWLIST entries whose file no longer imports startEngineRun - drop them (${staleEngineEntries.length}):`);
  for (const file of staleEngineEntries) console.log(`    - ${file}`);
}
if (gone.length > 0) {
  console.log(`  Baseline entries whose file no longer imports the kernel - drop them from BASELINE (${gone.length}):`);
  for (const file of gone) console.log(`    - ${file}`);
}
console.log('  §3.3: the one execution path is runAgent (packages/agent-run/src/runAgent.ts).');

const kernelViolations = ENFORCE ? loopImporters.length : extra.length;
const frontDoorViolations = ENFORCE ? runAgentImporters.length : 0;
const violations = kernelViolations + frontDoorViolations + policyImporters.length + innerImporters.length + gone.length + surfaceDrivers.length + staleEngineEntries.length;
if (violations > 0) {
  console.log(`  FAIL ${violations} problem(s): ${kernelViolations} kernel, ${frontDoorViolations} runAgent importer(s) (call openRun), ${policyImporters.length} policy reach-in, ${innerImporters.length} second driver in agent-run, ${surfaceDrivers.length} frontend driver(s) (call startRun), ${staleEngineEntries.length} stale engine allowlist entr${staleEngineEntries.length === 1 ? 'y' : 'ies'}, ${gone.length} stale baseline entr${gone.length === 1 ? 'y' : 'ies'}.`);
  process.exit(1);
}
console.log(`  PASS No importer outside the baseline (${loopImporters.length} of ${BASELINE.length} baseline file(s) remain).`);
process.exit(0);
