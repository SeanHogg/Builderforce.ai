/**
 * Rule 6 of `check-source-package-graph.mjs`: a published type surface never names a source-only package.
 *
 * `brain-embedded` links `@builderforce/agent-stall` as a devDependency and
 * re-exports six of its members. tsup INLINED them into the JS bundles — zero
 * references in `dist/index.mjs` — and left the declarations pointing at the bare
 * specifier, so the published `@seanhogg/builderforce-brain-embedded` shipped a
 * `dist/index.d.ts` importing a package that has no `dist`, is not a runtime
 * dependency, and that no consumer installs. Under `skipLibCheck` those six
 * exports silently lose their types instead of failing.
 *
 * Checked against the EMITTED declarations because that is the artefact that
 * ships. When a package has not been built, the guard says so rather than
 * counting it as a pass.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { collectSourceFiles } from './collectSourceFiles.mjs';
import { linkedPackageNames } from './declaredDependencies.mjs';
import { toPosix } from './moduleImports.mjs';

/**
 * @param {{ repoRoot: string, graph: any, projects: any[] }} run `projects`: every one discovered.
 * @returns {{ findings: import('./sourceGraphPackageRules.mjs').GraphFinding[], unbuilt: string[] }}
 */
export function publishedTypeFindings({ repoRoot, graph, projects }) {
  const findings = [];
  const unbuilt = [];
  for (const consumer of publishedConsumers(repoRoot, graph, projects)) {
    const declarations = collectSourceFiles(consumer.distDir, { match: /\.d\.[cm]?ts$/, missingOk: true });
    if (declarations.length === 0) {
      unbuilt.push(consumer.relative);
      continue;
    }
    for (const file of declarations) {
      const text = readFileSync(file, 'utf8');
      for (const specifier of graph.bySpecifier.keys()) {
        // The plain search first: it settles nearly every pair, and building a pattern for each cost seconds.
        if (!text.includes(specifier) || !new RegExp(`from ['"]${specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`).test(text)) continue;
        findings.push({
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
  return { findings, unbuilt };
}

/** Packages that publish a build AND link a source-only package. */
function publishedConsumers(repoRoot, graph, projects) {
  const names = new Set(graph.nodes.map((node) => node.name));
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
      relative: toPosix(relative(repoRoot, project.dir)),
      distDir: join(project.dir, 'dist'),
    });
  }
  return found;
}
