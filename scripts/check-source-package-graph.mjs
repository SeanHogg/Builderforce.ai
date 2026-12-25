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
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectSourceFiles } from './lib/collectSourceFiles.mjs';
import { createDirLister } from './lib/dirLister.mjs';
import { openImportFactsCache } from './lib/importFactsCache.mjs';
import { collectModuleSources, createImportScanner, loadParser, packageRoot, toPosix } from './lib/moduleImports.mjs';
import { stripComments } from './lib/stripComments.mjs';
import {
  declaredNames,
  linkedPackageNames,
  runtimeDeclaredNames,
  undeclaredImports,
} from './lib/declaredDependencies.mjs';
import { SKIP_DIRS } from './lib/skipDirs.mjs';
import { findTsconfigProjects, resolveThroughPaths, resolvesTo } from './lib/tsconfigPaths.mjs';
import { suggestedSubpathTarget, unresolvedNpmSubpaths } from './lib/npmSubpaths.mjs';
import { runtimeTwin, wranglerBundleProblems } from './lib/wranglerBundles.mjs';
import { sourcePackageGraph } from './sourcePackageGraph.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** @type {{ rule: string, detail: string, remedy: string }[]} */
const failures = [];

const ts = loadParser(repoRoot);
// One listing, one scanner and one cache for the whole run: the projects and rules below overlap heavily, so each
// directory is read once and each file parsed once, and a file unchanged since the last run is not even read.
const lister = createDirLister();
const cache = openImportFactsCache(repoRoot);
const scanner = createImportScanner({ ts, repoRoot, lister, cache });
const graph = await sourcePackageGraph(repoRoot, ts, scanner);
const specifiers = [...graph.bySpecifier.keys()];

// The specifier families rules 3–4 govern: the whole `@builderforce/` scope, plus
// each registry package outside it BY NAME (`EXTRA_SOURCE_PACKAGE_DIRS`, e.g.
// `@webdit/torch`) — the rest of that package's scope is built or bundled and stays
// out of the guard.
const GOVERNED = [
  ...new Set(graph.nodes.map((node) => (node.name.startsWith('@builderforce/') ? '@builderforce/' : node.name))),
];
const governs = (key) =>
  GOVERNED.some((family) => (family.endsWith('/') ? key.startsWith(family) : key === family || key.startsWith(`${family}/`)));

if (graph.nodes.length === 0) {
  console.error('❌  No source-only packages found under packages/ — the registry read empty, which would make every rule below pass vacuously.');
  process.exit(1);
}

// ── Rule 1: declared externals ───────────────────────────────────────────────
for (const node of graph.nodes) {
  const declared = declaredNames(node.manifest);
  const runtimeOnly = runtimeDeclaredNames(node.manifest);
  const offenders = undeclaredImports({
    imports: node.externals,
    declared,
    runtimeOnly,
    resolvedElsewhere: (specifier) => graph.bySpecifier.has(specifier),
  });
  for (const site of offenders) {
    const known = declared.has(site.specifier.split('/')[0]) || declared.has(site.specifier);
    failures.push({
      rule: 'declared externals',
      detail: `${site.relative}:${site.line} imports '${site.specifier}', which ${node.name} does not declare${known ? ' as a runtime dependency' : ''}.`,
      remedy: known
        ? `Move it from devDependencies to dependencies in ${node.relative}/package.json — a consumer installs neither this package nor its dev tree.`
        : `Add it to ${node.relative}/package.json under "dependencies" (or "devDependencies" if the import is test-only).`,
    });
  }
}

// ── Rule 5: no cycles ────────────────────────────────────────────────────────
for (const cycle of graph.cycles()) {
  failures.push({
    rule: 'no cycles',
    detail: `Import cycle between source-only packages: ${cycle.join(' → ')}.`,
    remedy: 'Move the shared shape into a third package that both import, so either can be aliased without the other.',
  });
}

// ── Rules 2–4: every project that touches these packages ─────────────────────
const projects = [];
// A config nobody can read is a project nobody checked, so it is a finding of its own.
const onUnreadable = (file, error) => {
  const atFault = error.file && error.file !== file ? `${toPosix(relative(repoRoot, error.file))}, which it extends,` : 'it';
  failures.push({
    rule: 'every project is read',
    detail: `${toPosix(relative(repoRoot, file))} was not checked, because ${atFault} ${error.reason ?? `could not be used: ${error.message}`}`,
    remedy: 'Make that file readable JSON (comments and trailing commas are fine), or delete it if nothing uses it.',
  });
};
for (const project of findTsconfigProjects(repoRoot, { listDir: lister.list, onUnreadable })) {
  const declaredHere = Object.keys(project.paths).filter((key) => specifiers.includes(key));
  const linked = linkedPackageNames(nearestManifest(project.dir, repoRoot));
  // One scanner across every project: `frontend/tsconfig.json` and the VS Code
  // canvas project compile overlapping trees, and reading them once each is the
  // difference between a guard that runs in seconds and one that runs in minutes.
  // Plus every file OUTSIDE those dirs the project reaches by relative import: tsc
  // compiles it into this program, so its package imports are this project's to
  // resolve. (`clients/vscode/webview` → `../src/pageEngineBridgeProtocol.ts` →
  // `@seanhogg/builderforce-local-inference` slipped through when only `include` was scanned.)
  const reached = await scanner.reachOutside(project.sources, GOVERNED);
  const sites = await scanner.scan([...project.sources, ...reached], GOVERNED);
  const imported = sites.map((site) => site.specifier).filter((specifier) => graph.bySpecifier.has(specifier));
  projects.push({ ...project, declaredHere, linked, imported: [...new Set(imported)].sort() });
}

cache.save();
for (const note of cache.notes) console.warn(note);

const relevant = projects.filter(
  (project) =>
    project.imported.length > 0 || Object.keys(project.paths).some(governs),
);

/**
 * Does this project resolve `specifier` at all?
 *
 * Two mechanisms, and a guard that knows only one cries wolf: a tsconfig `paths`
 * entry, or a `link:`/`file:` dependency whose `node_modules` symlink lets node
 * resolution follow the package's own `exports` into its `src`.
 */
function resolvesSpecifier(project, specifier) {
  if (resolvesTo(resolveThroughPaths(project.paths, project.dir, specifier), graph.entryBySpecifier.get(specifier))) {
    return true;
  }
  return project.linked.has(graph.bySpecifier.get(specifier)?.name ?? specifier);
}

if (relevant.length === 0) {
  console.error('❌  No tsconfig project resolves or imports a source-only package — discovery read empty, so rules 2–4 checked nothing.');
  process.exit(1);
}

const sourcePackageDirs = graph.nodes.map((node) => node.dir);
for (const project of relevant) {
  // Rule 3 + 2: everything the project imports, PLUS everything those packages
  // import, must resolve. The closure is the whole point — a project that
  // aliases `A` and compiles a file importing `A` still fails on `A`'s own
  // import of `B` unless `B` is spelled out here too.
  const required = graph.closure([...project.imported, ...project.declaredHere, ...project.linked]);
  for (const specifier of [...required].sort()) {
    if (!graph.bySpecifier.has(specifier)) continue; // a linked package that is not source-only
    if (resolvesSpecifier(project, specifier)) continue;

    const viaEdge = !project.imported.includes(specifier);
    failures.push({
      rule: viaEdge ? 'stated edges are closed' : 'direct imports resolve',
      detail: viaEdge
        ? `${project.relative} resolves a package that imports '${specifier}', but has no paths entry for it.`
        : `${project.relative} compiles sources that import '${specifier}', but has no paths entry for it.`,
      remedy: `Add "${specifier}": ["${pathsTargetFor(project, specifier)}"] to compilerOptions.paths in ${project.relative}.`,
    });
  }

  // Rule 9: an npm subpath those packages import resolves through THIS project's
  // `paths` onto an install it declares — the packages' own dirs are never installed in CI.
  const compiled = [...required].map((specifier) => ({ externals: graph.externalsBySpecifier.get(specifier) ?? [] }));
  for (const problem of unresolvedNpmSubpaths({ project, nodes: compiled, sourcePackageDirs, repoRoot })) {
    const { specifier } = problem.site;
    const suggested = suggestedSubpathTarget(project.dir, specifier, repoRoot) ?? `./node_modules/${specifier}`;
    failures.push({
      rule: 'npm subpaths resolve',
      detail:
        `${project.relative} compiles ${problem.site.relative}:${problem.site.line}, which imports '${specifier}'` +
        (problem.kind === 'unmapped'
          ? ', but has no paths entry for it (the package dir it is imported from is not installed in CI).'
          : problem.kind === 'undeclared-install'
            ? `, mapped into ${problem.ownerDir}/node_modules, whose package.json does not declare it.`
            : `, mapped to ${toPosix(relative(repoRoot, problem.target ?? ''))}, which does not exist.`),
      remedy:
        problem.kind === 'undeclared-install'
          ? `Declare '${packageRoot(specifier)}' in ${problem.ownerDir}/package.json and refresh its lockfile.`
          : `Add "${specifier}": ["${suggested}"] to compilerOptions.paths in ${project.relative} — the declaration its install's \`exports\` names (a uniform \`<pkg>/*\` wildcard covers a package whose layout is uniform).`,
    });
  }

  // Rule 10: a wrangler config beside this project bundles through THESE `paths`
  // (scripts/lib/wranglerBundles.mjs) — esbuild otherwise applies each package's own tsconfig.
  for (const problem of wranglerBundleProblems({ project, nodes: compiled })) {
    const config = toPosix(relative(repoRoot, problem.config));
    failures.push(
      problem.kind === 'tsconfig-not-forced'
        ? {
            rule: 'wrangler bundles through its project',
            detail:
              `${config} bundles ${project.relative}'s sources, whose source-only packages import npm subpaths, but does not ` +
              'name that tsconfig — esbuild then resolves each package file through its OWN tsconfig and node walk, which CI never installs.',
            remedy: `Add \`tsconfig = "${toPosix(relative(dirname(problem.config), project.file))}"\` at the top level of ${config}.`,
          }
        : {
            rule: 'wrangler bundles through its project',
            detail:
              `${project.relative} maps '${problem.specifier}' (imported by ${problem.site?.relative}:${problem.site?.line}) onto a declaration, ` +
              `${toPosix(relative(repoRoot, problem.target ?? ''))}; ${config} bundles through it and esbuild skips a .d.ts hit.`,
            remedy:
              `List the runtime file after the declaration: ["${toPosix(relative(project.dir, problem.target ?? ''))}", ` +
              `"${toPosix(relative(project.dir, runtimeTwin(problem.target ?? '')))}"] — tsc takes the first, esbuild skips it for the second.`,
          },
    );
  }

  // Rule 4: a governed key (`@builderforce/…`, or a registry package outside that
  // scope) that no longer names a real entry.
  for (const key of Object.keys(project.paths)) {
    if (!governs(key) || key.endsWith('/*')) continue;
    const entry = graph.entryBySpecifier.get(key);
    if (entry && resolvesTo(resolveThroughPaths(project.paths, project.dir, key), entry)) continue;
    failures.push({
      rule: 'no stale path',
      detail: `${project.relative} maps '${key}' to ${project.paths[key]?.[0] ?? '(nothing)'}, which is not where that package's source lives.`,
      remedy: entry
        ? `Point it at "${pathsTargetFor(project, key)}".`
        : `Remove it — no registered source package exports '${key}'.`,
    });
  }
}

// ── Rule 8: no compiler output beside the source it would shadow ─────────────
//
// Every project here is `noEmit` and these packages ship `src/` only, yet commit
// 28af68822 checked in ~2,940 `X.js` / `X.js.map` files emitted next to their
// `X.ts` (the clients/vscode root project compiled with emit forced on — its
// `sourceMap: true` and its import closure are what landed). Vite, vitest and
// esbuild try `.js` before `.ts`, so each stale copy silently replaced the real
// source: tests ran old code and `webview/vite.config.js` hid the real config.
// Checked on disk, not just in git, because the shadowing happens before commit.
// `.d.ts` is NOT matched: a hand-written ambient `declare module` beside the file
// that uses it (`stage3d/src/labels/troika.d.ts`) is legitimate.
const EMITTED = /^(.+?)(?:\.d\.ts\.map|\.js\.map|\.js)$/;
const sidecarRoots = [
  ...graph.nodes.map((node) => ({ dir: node.srcDir, recursive: true })),
  ...relevant.flatMap((project) => [
    ...project.sources.map((dir) => ({ dir, recursive: true })),
    { dir: project.dir, recursive: false }, // its top-level configs (`vite.config.ts`)
  ]),
];
const sidecars = new Map(); // owning root → absolute files
const visited = new Set();
const flagged = new Set();
for (const root of sidecarRoots) {
  const pending = [root.dir];
  while (pending.length) {
    const current = /** @type {string} */ (pending.pop());
    const key = `${current}|${root.recursive}`;
    if (visited.has(key) || visited.has(`${current}|true`)) continue;
    visited.add(key);
    const entries = lister.list(current);
    const names = new Set(entries.filter((entry) => entry.isFile()).map((entry) => entry.name));
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (root.recursive && !SKIP_DIRS.skips(entry.name, current)) pending.push(join(current, entry.name));
        continue;
      }
      const base = EMITTED.exec(entry.name)?.[1];
      if (!base || !(names.has(`${base}.ts`) || names.has(`${base}.tsx`))) continue;
      if (flagged.has(join(current, entry.name))) continue;
      flagged.add(join(current, entry.name));
      const owner = toPosix(relative(repoRoot, root.dir)) || '.';
      if (!sidecars.has(owner)) sidecars.set(owner, []);
      sidecars.get(owner).push(join(current, entry.name));
    }
  }
}
for (const [owner, files] of sidecars) {
  const shown = files.slice(0, 5).map((file) => toPosix(relative(repoRoot, file)));
  failures.push({
    rule: 'no emitted sidecars',
    detail:
      `${files.length} compiler output(s) under ${owner} sit beside the .ts they were emitted from and shadow it ` +
      `(vite/vitest/esbuild resolve .js first): ${shown.join(', ')}${files.length > shown.length ? ', …' : ''}.`,
    remedy:
      'Delete them (`git rm` if tracked). Type-check with the project as configured (`tsc -p <dir>` — every ' +
      'tsconfig here is noEmit); never pass `--noEmit false` or emit without an `outDir`.',
  });
}

// ── Rule 7: a JS toolchain DERIVES its aliases, never types them out ─────────
//
// The `tsconfig` `paths` have to be hand-written because JSON cannot import a
// module. Nothing else does — vite, vitest, esbuild and tsup all take a JS
// config, and `sourcePackages.mjs` exists so each one asks the manifests rather
// than keeping a list. Two had not been migrated and both had already drifted:
// `agent-runtime/vitest.config.ts` typed out six of the nine packages, and
// `worker/vitest.config.ts` typed out one in the OBJECT form, which matches by
// prefix and would have rewritten `@builderforce/agent-tools/node-path` to
// `…/src/index.ts/node-path`. Both are the exact failure the registry replaced.
//
// The test is a quoted specifier in CODE: a regex like `/^@builderforce\//` in a
// tsup `dts.resolve` is not an alias list, and comments naming a package are not
// either, so both are stripped or unmatched rather than exempted by name.
const CONFIG_FILE = /(?:^|[\\/])(?:vite|vitest|rollup|webpack|tsup|esbuild)(?:\.[^\\/]+)?\.config\.[cm]?[jt]s$|(?:^|[\\/])esbuild\.mjs$/;
const QUOTED_SPECIFIER = /['"]@builderforce\/[^'"]+['"]/;

for (const file of collectModuleSources(repoRoot, undefined, lister.list)) {
  if (!CONFIG_FILE.test(file)) continue;
  const code = stripComments(readFileSync(file, 'utf8'));
  if (!QUOTED_SPECIFIER.test(code)) continue;
  if (/from\s+['"][^'"]*sourcePackages\.mjs['"]/.test(code)) continue;

  failures.push({
    rule: 'toolchains derive their aliases',
    detail: `${toPosix(relative(repoRoot, file))} names a source-only package in a string instead of deriving the set.`,
    remedy:
      "Import `sourcePackageAliases` (vite/vitest) or `sourcePackageAliasMap` (esbuild) from " +
      'scripts/sourcePackages.mjs and spread it. A hand-written entry goes stale the next time a ' +
      'package is added, and the object form matches by PREFIX, which breaks subpath exports.',
  });
}

// ── Rule 6: a published type surface never names a source-only package ───────
//
// `brain-embedded` links `@builderforce/agent-stall` as a devDependency and
// re-exports six of its members. tsup INLINED them into the JS bundles — zero
// references in `dist/index.mjs` — and left the declarations pointing at the bare
// specifier, so the published `@seanhogg/builderforce-brain-embedded` shipped a
// `dist/index.d.ts` importing a package that has no `dist`, is not a runtime
// dependency, and that no consumer installs. Under `skipLibCheck` those six
// exports silently lose their types instead of failing.
//
// Checked against the EMITTED declarations because that is the artefact that
// ships. When a package has not been built, the guard says so rather than
// counting it as a pass.
const unbuilt = [];
for (const consumer of publishedConsumers(repoRoot, graph)) {
  const declarations = collectDeclarationFiles(consumer.distDir);
  if (declarations.length === 0) {
    unbuilt.push(consumer.relative);
    continue;
  }
  for (const file of declarations) {
    const text = readFileSync(file, 'utf8');
    for (const specifier of specifiers) {
      // The plain search first: it settles nearly every pair, and building a pattern for each cost seconds.
      if (!text.includes(specifier) || !new RegExp(`from ['"]${specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`).test(text)) continue;
      failures.push({
        rule: 'published surface is self-contained',
        detail: `${toPosix(relative(repoRoot, file))} re-exports from '${specifier}', a source-only package that ships no dist and that ${consumer.name}'s consumers never install.`,
        remedy:
          `Inline it into the declarations — for tsup, \`dts: { resolve: [/^@builderforce\\//] }\` in ` +
          `${consumer.relative}/tsup.config.ts — then rebuild. Moving it to \`dependencies\` does not help: a ` +
          '`link:` specifier cannot be published.',
      });
      break;
    }
  }
}

/** Packages that publish a build AND link a source-only package. */
function publishedConsumers(root, sourceGraph) {
  const names = new Set(sourceGraph.nodes.map((node) => node.name));
  const found = [];
  for (const project of projects) {
    const manifestPath = join(project.dir, 'package.json');
    if (!existsSync(manifestPath)) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const types = manifest.types ?? manifest.typings ?? manifest.exports?.['.']?.types;
    if (typeof types !== 'string' || !types.includes('dist')) continue;
    if (![...linkedPackageNames(manifest)].some((name) => names.has(name))) continue;
    if (found.some((entry) => entry.dir === project.dir)) continue;
    found.push({
      name: manifest.name ?? project.relative,
      dir: project.dir,
      relative: toPosix(relative(root, project.dir)),
      distDir: join(project.dir, 'dist'),
    });
  }
  return found;
}

/** Every emitted declaration file under a package's `dist`. */
function collectDeclarationFiles(distDir) {
  return collectSourceFiles(distDir, { match: /\.d\.[cm]?ts$/, missingOk: true });
}

/** The nearest `package.json` at or above `dir`, stopping at the repo root. */
function nearestManifest(dir, root) {
  let current = dir;
  for (;;) {
    const candidate = join(current, 'package.json');
    if (existsSync(candidate)) return JSON.parse(readFileSync(candidate, 'utf8'));
    if (current === root) return {};
    const parent = dirname(current);
    if (parent === current) return {};
    current = parent;
  }
}

/** The `paths` target a project should write, relative to its own directory. */
function pathsTargetFor(project, specifier) {
  const entry = graph.entryBySpecifier.get(specifier);
  if (!entry) return '(unknown)';
  const rel = toPosix(relative(project.dir, entry));
  return rel.startsWith('.') ? rel : `./${rel}`;
}

// ── Report ───────────────────────────────────────────────────────────────────
if (failures.length > 0) {
  console.error(`❌  Source-package graph: ${failures.length} problem(s).\n`);
  const byRule = new Map();
  for (const failure of failures) {
    if (!byRule.has(failure.rule)) byRule.set(failure.rule, []);
    byRule.get(failure.rule).push(failure);
  }
  for (const [rule, entries] of byRule) {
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
if (unbuilt.length > 0) {
  console.log(
    `ℹ️   Not built, so their declarations could not be checked: ${unbuilt.join(', ')}. ` +
      'Run their build before a release — `prepublishOnly` does, but only at publish time.',
  );
}
console.log(
  `✅  Source-package graph: ${graph.nodes.length} source-only package(s), ${edgeCount} inter-package edge(s), ` +
    `${relevant.length} tsconfig project(s) checked — every external declared, every alias set closed.`,
);
