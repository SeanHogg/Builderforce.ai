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
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runFileRules } from '../packages/agent-tools/src/scan/node/fileRules.mjs';
import { executionRule } from './lib/executionRule.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const root = process.env.ONE_EXECUTION_ROOT ? resolve(process.env.ONE_EXECUTION_ROOT) : repo;
const [result] = runFileRules(root, [executionRule], false, repo);
console.log(result.output);
const enforce = process.argv.includes('--enforce');
process.exitCode = result.violations.some(f => enforce || !f.message.startsWith('run-agent ')) ? 1 : 0;
