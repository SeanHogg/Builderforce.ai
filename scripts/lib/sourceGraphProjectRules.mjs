/**
 * Rules 2, 3, 4, 9 and 10 of `check-source-package-graph.mjs`: what ONE tsconfig project's `paths` owe the source-only
 * packages it compiles.
 */
import { dirname, relative } from 'node:path';
import { packageRoot, toPosix } from './moduleImports.mjs';
import { suggestedSubpathTarget, unresolvedNpmSubpaths } from './npmSubpaths.mjs';
import { resolvesTo, resolveThroughPaths } from './tsconfigPaths.mjs';
import { runtimeTwin, wranglerBundleProblems } from './wranglerBundles.mjs';

/** @typedef {import('./sourceGraphPackageRules.mjs').GraphFinding} GraphFinding */

/**
 * @param {any} project One of `discoverProjects`.
 * @param {{ repoRoot: string, graph: any, governs: (key: string) => boolean }} run
 * @returns {GraphFinding[]}
 */
export function projectFindings(project, { repoRoot, graph, governs }) {
  // Rule 3 + 2: everything the project imports, PLUS everything those packages
  // import, must resolve. The closure is the whole point — a project that
  // aliases `A` and compiles a file importing `A` still fails on `A`'s own
  // import of `B` unless `B` is spelled out here too.
  const required = graph.closure([...project.imported, ...project.declaredHere, ...project.linked]);
  const compiled = [...required].map((specifier) => ({ externals: graph.externalsBySpecifier.get(specifier) ?? [] }));
  return [
    ...unresolvedPackages(project, required, graph),
    ...npmSubpathFindings(project, compiled, graph, repoRoot),
    ...wranglerFindings(project, compiled, repoRoot),
    ...stalePaths(project, graph, governs),
  ];
}

/** Rules 2 and 3. */
function unresolvedPackages(project, required, graph) {
  const findings = [];
  for (const specifier of [...required].sort()) {
    if (!graph.bySpecifier.has(specifier)) continue; // a linked package that is not source-only
    if (resolvesSpecifier(project, specifier, graph)) continue;

    const viaEdge = !project.imported.includes(specifier);
    findings.push({
      rule: viaEdge ? 'stated edges are closed' : 'direct imports resolve',
      detail: viaEdge
        ? `${project.relative} resolves a package that imports '${specifier}', but has no paths entry for it.`
        : `${project.relative} compiles sources that import '${specifier}', but has no paths entry for it.`,
      remedy: `Add "${specifier}": ["${pathsTargetFor(project, specifier, graph)}"] to compilerOptions.paths in ${project.relative}.`,
    });
  }
  return findings;
}

/**
 * Rule 9: an npm subpath those packages import resolves through THIS project's
 * `paths` onto an install it declares — the packages' own dirs are never installed in CI.
 */
function npmSubpathFindings(project, compiled, graph, repoRoot) {
  const sourcePackageDirs = graph.nodes.map((node) => node.dir);
  return unresolvedNpmSubpaths({ project, nodes: compiled, sourcePackageDirs, repoRoot }).map((problem) => {
    const { specifier } = problem.site;
    const suggested = suggestedSubpathTarget(project.dir, specifier, repoRoot) ?? `./node_modules/${specifier}`;
    return {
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
    };
  });
}

/**
 * Rule 10: a wrangler config beside this project bundles through THESE `paths`
 * (`wranglerBundles.mjs`) — esbuild otherwise applies each package's own tsconfig.
 */
function wranglerFindings(project, compiled, repoRoot) {
  return wranglerBundleProblems({ project, nodes: compiled }).map((problem) => {
    const config = toPosix(relative(repoRoot, problem.config));
    return problem.kind === 'tsconfig-not-forced'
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
        };
  });
}

/**
 * Rule 4: a governed key (`@builderforce/…`, or a registry package outside that
 * scope) that no longer names a real entry.
 */
function stalePaths(project, graph, governs) {
  const findings = [];
  for (const key of Object.keys(project.paths)) {
    if (!governs(key) || key.endsWith('/*')) continue;
    const entry = graph.entryBySpecifier.get(key);
    if (entry && resolvesTo(resolveThroughPaths(project.paths, project.dir, key), entry)) continue;
    findings.push({
      rule: 'no stale path',
      detail: `${project.relative} maps '${key}' to ${project.paths[key]?.[0] ?? '(nothing)'}, which is not where that package's source lives.`,
      remedy: entry
        ? `Point it at "${pathsTargetFor(project, key, graph)}".`
        : `Remove it — no registered source package exports '${key}'.`,
    });
  }
  return findings;
}

/**
 * Does this project resolve `specifier` at all?
 *
 * Two mechanisms, and a guard that knows only one cries wolf: a tsconfig `paths`
 * entry, or a `link:`/`file:` dependency whose `node_modules` symlink lets node
 * resolution follow the package's own `exports` into its `src`.
 */
function resolvesSpecifier(project, specifier, graph) {
  if (resolvesTo(resolveThroughPaths(project.paths, project.dir, specifier), graph.entryBySpecifier.get(specifier))) {
    return true;
  }
  return project.linked.has(graph.bySpecifier.get(specifier)?.name ?? specifier);
}

/** The `paths` target a project should write, relative to its own directory. */
function pathsTargetFor(project, specifier, graph) {
  const entry = graph.entryBySpecifier.get(specifier);
  if (!entry) return '(unknown)';
  const rel = toPosix(relative(project.dir, entry));
  return rel.startsWith('.') ? rel : `./${rel}`;
}
