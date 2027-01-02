/**
 * Rules 1 and 5 of `check-source-package-graph.mjs`: what each source-only package says about itself. Its externals are
 * declared, and no two packages import each other.
 *
 * @typedef {{ rule: string, detail: string, remedy: string }} GraphFinding What every rule family of that guard returns.
 */
import { declaredNames, runtimeDeclaredNames, undeclaredImports } from './declaredDependencies.mjs';

/** Rule 1: declared externals. @returns {GraphFinding[]} */
export function undeclaredExternals(graph) {
  const findings = [];
  for (const node of graph.nodes) {
    const declared = declaredNames(node.manifest);
    const offenders = undeclaredImports({
      imports: node.externals,
      declared,
      runtimeOnly: runtimeDeclaredNames(node.manifest),
      resolvedElsewhere: (specifier) => graph.bySpecifier.has(specifier),
    });
    for (const site of offenders) {
      const known = declared.has(site.specifier.split('/')[0]) || declared.has(site.specifier);
      findings.push({
        rule: 'declared externals',
        detail: `${site.relative}:${site.line} imports '${site.specifier}', which ${node.name} does not declare${known ? ' as a runtime dependency' : ''}.`,
        remedy: known
          ? `Move it from devDependencies to dependencies in ${node.relative}/package.json — a consumer installs neither this package nor its dev tree.`
          : `Add it to ${node.relative}/package.json under "dependencies" (or "devDependencies" if the import is test-only).`,
      });
    }
  }
  return findings;
}

/** Rule 5: no cycles. @returns {GraphFinding[]} */
export function packageCycles(graph) {
  return graph.cycles().map((cycle) => ({
    rule: 'no cycles',
    detail: `Import cycle between source-only packages: ${cycle.join(' → ')}.`,
    remedy: 'Move the shared shape into a third package that both import, so either can be aliased without the other.',
  }));
}
