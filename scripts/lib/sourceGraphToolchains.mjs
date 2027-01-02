/**
 * Rule 7 of `check-source-package-graph.mjs`: a JS toolchain DERIVES its aliases, never types them out.
 *
 * The `tsconfig` `paths` have to be hand-written because JSON cannot import a
 * module. Nothing else does — vite, vitest, esbuild and tsup all take a JS
 * config, and `sourcePackages.mjs` exists so each one asks the manifests rather
 * than keeping a list. Two had not been migrated and both had already drifted:
 * `agent-runtime/vitest.config.ts` typed out six of the nine packages, and
 * `worker/vitest.config.ts` typed out one in the OBJECT form, which matches by
 * prefix and would have rewritten `@builderforce/agent-tools/node-path` to
 * `…/src/index.ts/node-path`. Both are the exact failure the registry replaced.
 *
 * The test is a quoted specifier in CODE: a regex like `/^@builderforce\//` in a
 * tsup `dts.resolve` is not an alias list, and comments naming a package are not
 * either, so both are stripped or unmatched rather than exempted by name.
 */
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { collectModuleSources, toPosix } from './moduleImports.mjs';
import { stripComments } from './stripComments.mjs';

const CONFIG_FILE = /(?:^|[\\/])(?:vite|vitest|rollup|webpack|tsup|esbuild)(?:\.[^\\/]+)?\.config\.[cm]?[jt]s$|(?:^|[\\/])esbuild\.mjs$/;
const QUOTED_SPECIFIER = /['"]@builderforce\/[^'"]+['"]/;

/** @returns {import('./sourceGraphPackageRules.mjs').GraphFinding[]} */
export function handWrittenAliases({ repoRoot, lister }) {
  const findings = [];
  for (const file of collectModuleSources(repoRoot, undefined, lister.list)) {
    if (!CONFIG_FILE.test(file)) continue;
    const code = stripComments(readFileSync(file, 'utf8'));
    if (!QUOTED_SPECIFIER.test(code)) continue;
    if (/from\s+['"][^'"]*sourcePackages\.mjs['"]/.test(code)) continue;

    findings.push({
      rule: 'toolchains derive their aliases',
      detail: `${toPosix(relative(repoRoot, file))} names a source-only package in a string instead of deriving the set.`,
      remedy:
        "Import `sourcePackageAliases` (vite/vitest) or `sourcePackageAliasMap` (esbuild) from " +
        'scripts/sourcePackages.mjs and spread it. A hand-written entry goes stale the next time a ' +
        'package is added, and the object form matches by PREFIX, which breaks subpath exports.',
    });
  }
  return findings;
}
