#!/usr/bin/env node
/**
 * Source-package graph guard.
 *
 * The packages under `packages/` whose `exports` point straight at `src/` ship no
 * `dist` and are never installed. Nothing resolves them by plain node resolution,
 * so every consumer spells them out — vite/vitest/esbuild derive that list from
 * `sourcePackages.mjs`, and the `tsconfig` `paths` cannot import a module, so they
 * stay hand-written JSON. Both build failures this arrangement has produced were
 * the same shape: a package wired everywhere the author checked and missing from
 * the one list they did not.
 *
 * Deriving the JS lists closed three of those holes. This guard closes the rest,
 * and it is the ONLY implementation of the rules — `clients/vscode/src/
 * sourcePackages.test.ts` asserts through the same modules, and the
 * `.claude/hooks/source-package-graph-guard.mjs` PostToolUse hook runs this file,
 * so the editor, `npm test` and CI can never disagree about what the rule is.
 *
 * This file collects the inputs, runs the rules and prints. Each rule family is a
 * module of its own, `scripts/lib/sourceGraph*.mjs`.
 *
 * TEN RULES:
 *
 *  1. DECLARED EXTERNALS. Every non-builtin import in a source-only package's
 *     `src/` that is not another source-only package must appear in that
 *     package's own manifest — and, outside test files, in `dependencies` or
 *     `peerDependencies` rather than `devDependencies`, because a consumer
 *     installs neither the package nor its dev tree. An undeclared external is
 *     resolved by whatever the consumer happens to have hoisted.
 *
 *  2. STATED EDGES ARE CLOSED. If a source-only package imports another, every
 *     toolchain that resolves the first must resolve the second. This is the
 *     obligation nothing else records: the edge lives only in an import
 *     statement, so a consumer aliasing one and not the other builds fine until
 *     it does not.
 *
 *  3. DIRECT IMPORTS RESOLVE. Every source-only specifier a project's own
 *     sources import must resolve through that project's `paths`. "Own sources"
 *     are its included and aliased dirs PLUS every file outside them it reaches by
 *     relative import, transitively — tsc compiles those too.
 *
 *  4. NO STALE PATH. A `@builderforce/*` `paths` key that no longer matches the
 *     registry points at a file that has moved or gone.
 *
 *  5. NO CYCLES. Two source-only packages that import each other cannot be split
 *     later without breaking every consumer at once.
 *
 *  6. A PUBLISHED TYPE SURFACE IS SELF-CONTAINED. A built package's emitted
 *     `.d.ts` may not re-export from a source-only package: it has no `dist`, is
 *     not a runtime dependency, and no consumer installs it.
 *
 *  7. TOOLCHAINS DERIVE THEIR ALIASES. Only `tsconfig` `paths` are hand-written,
 *     because JSON cannot import a module. Every JS config takes the set from
 *     `sourcePackages.mjs` instead of naming packages in strings.
 *
 *  8. NO EMITTED SIDECARS. No `X.js` / `X.js.map` / `X.d.ts.map` beside
 *     an `X.ts`/`X.tsx` in a source-only package's `src/` or a consuming project's
 *     sources: bundlers resolve `.js` first, so a stale emit replaces the source.
 *
 *  9. NPM SUBPATHS RESOLVE. Rule 3 for the OTHER half of what those packages
 *     import: an npm subpath (`@seanhogg/builderforce-memory/stats`) in a
 *     source-only package a project compiles resolves from the package's real
 *     dir, which CI never installs — so it must resolve through the project's
 *     `paths`, onto an install whose manifest declares it, at a file that exists
 *     when that install is present (`scripts/lib/npmSubpaths.mjs`).
 *
 * 10. A WRANGLER BUNDLE RESOLVES THROUGH ITS PROJECT. Rule 9 for esbuild under
 *     `wrangler deploy`, which takes no plugin and applies each file's NEAREST
 *     tsconfig: a wrangler config beside a project whose packages import npm
 *     subpaths names that project's tsconfig (so its `paths` reach every file in
 *     the bundle), and each of those subpaths lists a runtime file after its
 *     declaration — esbuild skips a `.d.ts` candidate (`scripts/lib/wranglerBundles.mjs`).
 *
 * Projects are DISCOVERED, not listed: the guard walks the repo for tsconfigs and
 * checks every one that resolves or imports these packages. The list it replaced
 * named three projects and there are nine.
 *
 * Run: `node scripts/check-source-package-graph.mjs` from anywhere in the repo.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDirLister } from './lib/dirLister.mjs';
import { openImportFactsCache } from './lib/importFactsCache.mjs';
import { createImportScanner, loadParser } from './lib/moduleImports.mjs';
import { gitKnown } from './lib/repoFiles.mjs';
import { packageCycles, undeclaredExternals } from './lib/sourceGraphPackageRules.mjs';
import { projectFindings } from './lib/sourceGraphProjectRules.mjs';
import { discoverProjects, governedSpecifiers } from './lib/sourceGraphProjects.mjs';
import { publishedTypeFindings } from './lib/sourceGraphPublishedTypes.mjs';
import { emittedSidecars } from './lib/sourceGraphSidecars.mjs';
import { handWrittenAliases } from './lib/sourceGraphToolchains.mjs';
import { sourcePackageGraph } from './sourcePackageGraph.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const ts = loadParser(repoRoot);
// One listing, one scanner and one cache for the whole run: the projects and rules below overlap heavily, so each
// directory is read once and each file parsed once, and a file unchanged since the last run is not even read.
// It lists what git knows or would add, so a git-ignored scratch copy of the repo is not read as part of it; the whole
// disk where git cannot answer.
const known = gitKnown(repoRoot);
const lister = createDirLister({ keeps: known });
const cache = openImportFactsCache(repoRoot);
const scanner = createImportScanner({ ts, repoRoot, lister, cache });
const graph = await sourcePackageGraph(repoRoot, ts, scanner);

if (graph.nodes.length === 0) {
  console.error('❌  No source-only packages found under packages/ — the registry read empty, which would make every rule below pass vacuously.');
  process.exit(1);
}

const { families, governs } = governedSpecifiers(graph);
const { projects, findings: unreadable } = await discoverProjects({ repoRoot, graph, lister, scanner, families });

cache.save();
for (const note of cache.notes) console.warn(note);

const relevant = projects.filter(
  (project) => project.imported.length > 0 || Object.keys(project.paths).some(governs),
);
if (relevant.length === 0) {
  console.error('❌  No tsconfig project resolves or imports a source-only package — discovery read empty, so rules 2–4 checked nothing.');
  process.exit(1);
}

const published = publishedTypeFindings({ repoRoot, graph, projects });
// In the order they are reported.
const failures = [
  ...undeclaredExternals(graph),
  ...packageCycles(graph),
  ...unreadable,
  ...relevant.flatMap((project) => projectFindings(project, { repoRoot, graph, governs })),
  ...emittedSidecars({ repoRoot, graph, projects: relevant, lister, known }),
  ...handWrittenAliases({ repoRoot, lister }),
  ...published.findings,
];

// ── Report ───────────────────────────────────────────────────────────────────
if (failures.length > 0) {
  console.error(`❌  Source-package graph: ${failures.length} problem(s).\n`);
  for (const [rule, entries] of Map.groupBy(failures, (failure) => failure.rule)) {
    console.error(`  ${rule}:`);
    for (const entry of entries) {
      console.error(`    - ${entry.detail}`);
      console.error(`      → ${entry.remedy}`);
    }
    console.error('');
  }
  console.error(
    '   These packages ship no dist and are never installed, so nothing resolves them\n' +
      '   by plain node resolution and nothing states what resolving one costs. The JS\n' +
      '   toolchains derive their aliases from scripts/sourcePackages.mjs; the tsconfig\n' +
      '   paths are hand-written and are what this guard holds to the same set.\n',
  );
  process.exit(1);
}

const edgeCount = graph.nodes.reduce((total, node) => total + node.edges.size, 0);
if (published.unbuilt.length > 0) {
  console.log(
    `ℹ️   Not built, so their declarations could not be checked: ${published.unbuilt.join(', ')}. ` +
      'Run their build before a release — `prepublishOnly` does, but only at publish time.',
  );
}
console.log(
  `✅  Source-package graph: ${graph.nodes.length} source-only package(s), ${edgeCount} inter-package edge(s), ` +
    `${relevant.length} tsconfig project(s) checked — every external declared, every alias set closed.`,
);
