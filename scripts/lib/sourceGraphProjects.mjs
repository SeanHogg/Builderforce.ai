/**
 * The tsconfig projects `check-source-package-graph.mjs` holds to its rules, discovered by walking the repo, each with the
 * source-only packages it imports, maps and links.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { linkedPackageNames } from './declaredDependencies.mjs';
import { toPosix } from './moduleImports.mjs';
import { findTsconfigProjects } from './tsconfigPaths.mjs';

/**
 * The specifier families rules 3–4 govern: the whole `@builderforce/` scope, plus
 * each registry package outside it BY NAME (`EXTRA_SOURCE_PACKAGE_DIRS`, e.g.
 * `@webdit/torch`) — the rest of that package's scope is built or bundled and stays
 * out of the guard.
 *
 * @returns {{ families: string[], governs: (key: string) => boolean }}
 */
export function governedSpecifiers(graph) {
  const families = [
    ...new Set(graph.nodes.map((node) => (node.name.startsWith('@builderforce/') ? '@builderforce/' : node.name))),
  ];
  const governs = (key) =>
    families.some((family) => (family.endsWith('/') ? key.startsWith(family) : key === family || key.startsWith(`${family}/`)));
  return { families, governs };
}

/**
 * @param {{ repoRoot: string, graph: any, lister: any, scanner: any, families: string[] }} run
 * @returns {Promise<{ projects: any[], findings: import('./sourceGraphPackageRules.mjs').GraphFinding[] }>} `findings`: the
 *   configs nobody can read. Such a project is one nobody checked, so each is a finding of its own.
 */
export async function discoverProjects({ repoRoot, graph, lister, scanner, families }) {
  const findings = [];
  const onUnreadable = (file, error) => {
    const atFault = error.file && error.file !== file ? `${toPosix(relative(repoRoot, error.file))}, which it extends,` : 'it';
    findings.push({
      rule: 'every project is read',
      detail: `${toPosix(relative(repoRoot, file))} was not checked, because ${atFault} ${error.reason ?? `could not be used: ${error.message}`}`,
      remedy: 'Make that file readable JSON (comments and trailing commas are fine), or delete it if nothing uses it.',
    });
  };
  const projects = [];
  for (const project of findTsconfigProjects(repoRoot, { listDir: lister.list, onUnreadable })) {
    const declaredHere = Object.keys(project.paths).filter((key) => graph.bySpecifier.has(key));
    const linked = linkedPackageNames(nearestManifest(project.dir, repoRoot));
    // One scanner across every project: `frontend/tsconfig.json` and the VS Code
    // canvas project compile overlapping trees, and reading them once each is the
    // difference between a guard that runs in seconds and one that runs in minutes.
    // Plus every file OUTSIDE those dirs the project reaches by relative import: tsc
    // compiles it into this program, so its package imports are this project's to
    // resolve. (`clients/vscode/webview` → `../src/pageEngineBridgeProtocol.ts` →
    // `@seanhogg/builderforce-local-inference` slipped through when only `include` was scanned.)
    const reached = await scanner.reachOutside(project.sources, families);
    const sites = await scanner.scan([...project.sources, ...reached], families);
    const imported = sites.map((site) => site.specifier).filter((specifier) => graph.bySpecifier.has(specifier));
    projects.push({ ...project, declaredHere, linked, imported: [...new Set(imported)].sort() });
  }
  return { projects, findings };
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
