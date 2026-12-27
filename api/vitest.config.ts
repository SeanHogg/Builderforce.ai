import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { sourcePackageAliases, sourcePackageRoots } from '../scripts/sourcePackages.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * Test globs for the SOURCE-ONLY packages, derived from the same registry as the
 * aliases below. This was one glob over every directory under `packages/` and
 * everything beneath its `src`, which is a different set: `packages/brain-ui` is a
 * BUILT package with its own lockfile, its own `vitest.config.ts` and a `react`
 * devDependency this suite never installs. The glob ran its three test files here
 * anyway and the API deploy failed on "Cannot find package 'react'" for tests that
 * belong to, and pass in, another package. A source-only package is exactly one
 * with no install of its own: the set `sourcePackageRoots()` already computes.
 */
const API_ROOT = fileURLToPath(new URL('.', import.meta.url));
/**
 * Source-only packages that are NOT the API's to test: they are consumed by the web
 * host, resolve their peers (react, testing-library, jsdom) from `frontend/node_modules`
 * through their own `vitest.config.ts`, and run in their own CI leg
 * (`pnpm --dir ../packages/knowledge-graph-view run test`). Collected here their
 * React-rendering `.test.ts` files failed every API shard on "Cannot find package
 * '@testing-library/react'" — the same failure brain-ui caused before it was excluded.
 */
// `agent-tools` runs in its own `verify-kernel` leg with its own install (its schema test needs ajv-draft-04,
// which the API never installs).
// `documents` runs in the documents Worker's own suite (`documents/vitest.config.ts`): its libraries (pdf-lib, pptxgenjs)
// are not this install's, which no longer carries them.
// `agent-world` draws DOM: its view tests run under jsdom, which only the frontend install carries, so they run in the
// frontend's guards leg (`pnpm --dir ../packages/agent-world run test`).
// `stage3d` likewise: its DOM tests (`dom/isTypingTarget.test.ts`) need jsdom, which the API never installs; they run in the
// frontend's guards leg (`pnpm --dir ../packages/stage3d run test`, release.yml).
// `design-system` likewise: its token reader test (`tokens.test.ts`) runs under jsdom; it runs in the same guards leg.
// `model-studio` likewise: its panels render React under jsdom and its engine tests need the frontend's engine install; same guards leg.
const TESTED_BY_THEIR_HOST = new Set(['knowledge-graph-view', 'agent-tools', 'documents', 'agent-world', 'stage3d', 'code-editor', 'design-system', 'model-studio']);
const sourcePackageTests = sourcePackageRoots(REPO_ROOT)
  .filter((root) => !TESTED_BY_THEIR_HOST.has(path.basename(path.dirname(root))))
  .map(
  (root) => `${path.relative(API_ROOT, root).split(path.sep).join('/')}/**/*.test.ts`,
);

/**
 * Vitest keys a manual `vi.mock` with `normalizeResolvedIdToUrl`, which emits the
 * root-relative `/src/…` URL only when `resolvedId.startsWith(root)`. On Windows
 * the resolver keeps the filesystem drive letter (`C:/…`) while a root taken from
 * `process.cwd()` / `import.meta.url` is often `c:/…`. The case-sensitive check
 * fails, the mock is stored as `/@fs/C:/…`, and the transformed import requests
 * `/src/…` — every manual mock is a silent no-op. Pin root to the native realpath
 * so the drive letter matches resolved ids. Do NOT rewrite resolve ids to chase
 * root: that loads a second copy of packages like `yjs` and breaks identity checks.
 */
function windowsNativeRoot(fallback: string): string {
  if (process.platform !== 'win32') return fallback;
  try {
    return fs.realpathSync.native(fallback);
  } catch {
    return fallback;
  }
}

// Vitest does not read tsconfig `paths`, so the source-only shared packages
// (`@builderforce/agent-tools`, resolved via tsconfig paths for tsc + wrangler/esbuild
// bundling) need explicit resolve aliases here too. They point at the package source
// (vitest transforms TS on the fly).
export default defineConfig({
  root: windowsNativeRoot(API_ROOT),
  test: {
    // Reset the module-global L1 read-through cache before every test so
    // cache-backed tests are order-independent (see test/setup.ts).
    setupFiles: ['./test/setup.ts'],
    /**
     * Worker threads, not the default `forks` pool. This suite is ~520 files whose
     * cost is almost entirely module loading — measured at 320s wall, of which the
     * tests themselves were 116s and importing was 1233s of cumulative worker time.
     * A fork pays a fresh process AND a cold module graph per file; threads reuse the
     * transform cache, which takes the same suite to 140s with identical results.
     *
     * `isolate` stays ON deliberately. Turning it off takes this to ~35s, and 104
     * tests across 26 files then fail: module-global state (the read-through L1 cache
     * among them) is reset per TEST by `test/setup.ts`, never per FILE, so files
     * sharing a worker registry see each other's writes. The 105s that isolation
     * costs is buying real independence, not overhead — do not trade it away without
     * first making that state per-file.
     */
    pool: 'threads',
    // `@cloudflare/containers` imports `cloudflare:workers`, which Node cannot load. Inlining it
    // lets a test `vi.mock('cloudflare:workers')` and exercise the REAL Container class
    // (AgentContainerDO.realLibrary.test.ts). Tests that mock the package itself are unaffected.
    server: { deps: { inline: ['@cloudflare/containers'] } },
    // The source-only packages under `packages/` have no install of their own, so
    // their tests ran NOWHERE: `packages/kimi-oauth/src/index.test.ts` was green by
    // never executing. This suite already aliases every one of them, so it runs
    // them too — a package's contract is checked wherever its consumer is. Built
    // packages (`brain-ui`) test themselves; see `sourcePackageTests` above.
    include: ['src/**/*.{test,spec}.ts', ...sourcePackageTests],
  },
  resolve: {
    // Derived from the package manifests, never listed: every tsconfig path
    // needs its alias twin, and hand-keeping the two lists in step failed —
    // `@builderforce/learned-routing` was in `tsconfig.json` and not here, so
    // `vitest run src/application/llm` failed the whole directory with "Cannot
    // find package" while the full-suite run passed on luck of the module graph.
    alias: [
      { find: '@oxc-parser/binding-wasm32-wasip1/wasm.wasm', replacement: path.join(API_ROOT, 'test/workerParserWasm.mjs') },
      ...sourcePackageAliases(REPO_ROOT),
    ],
  },
});
