#!/usr/bin/env node
/**
 * Publish guard: a published package must not need anything a registry install
 * cannot resolve.
 *
 *   node scripts/check-publishable-deps.mjs <package-dir>...
 *
 * 1. `dependencies`, `peerDependencies` and `optionalDependencies` are what a
 *    consumer's install resolves, so none may be `file:`, `link:`, `workspace:` or
 *    `portal:`. `devDependencies` may keep local links (private, bundled packages
 *    such as @webdit/* live there).
 * 2. When `dist` exists, every bare specifier its JS and declaration files import
 *    must be a declared dependency/peer, a Node builtin, or in ALLOWED_IMPORTS —
 *    so a private package that should have been bundled cannot leak through. The scan
 *    reads text; a hit is confirmed by the parser, so an import quoted in a string passes.
 */
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectSourceFiles } from './lib/collectSourceFiles.mjs';
import { confirmedImports, undeclaredImports } from './lib/distImports.mjs';
import { mapPooled } from './lib/moduleImports.mjs';
import { loadParser } from './lib/oxcParse.mjs';

const FIELDS = ['dependencies', 'peerDependencies', 'optionalDependencies'];
const LOCAL = /^(file|link|workspace|portal):/;
const BUILT_FILE = /\.(mjs|cjs|js|d\.ts|d\.mts|d\.cts)$/;

/** Packages a built file may import without declaring. Keep this empty unless a reason is written next to the entry. */
const ALLOWED_IMPORTS = [];

const walk = (dir) => collectSourceFiles(dir, { match: BUILT_FILE, missingOk: true });

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Loaded on the first hit only: most packages have none, and a package's CI job may not install a parser. */
let parser;
function confirmed(names, file, text) {
  try {
    parser ??= loadParser(REPO_ROOT);
    return confirmedImports(names, parser(file, text));
  } catch {
    // error-logging: with no parser, or a file it cannot read, the text scan's hits stand and are reported as problems
    return names;
  }
}

const dirs = process.argv.slice(2);
if (dirs.length === 0) {
  console.error('usage: check-publishable-deps.mjs <package-dir>...');
  process.exit(2);
}

const problems = [];
const packages = await mapPooled(dirs, async (dir) => {
  const root = resolve(dir);
  return { root, pkg: JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) };
});
for (const { root, pkg } of packages) {
  for (const field of FIELDS) {
    for (const [name, spec] of Object.entries(pkg[field] ?? {})) {
      if (LOCAL.test(String(spec))) {
        problems.push(`${pkg.name}: ${field}["${name}"] = "${spec}" cannot be installed from the registry. Bundle it (tsup noExternal) and move it to devDependencies.`);
      }
    }
  }
  const findings = await mapPooled(walk(join(root, 'dist')), async (file) => {
    const text = await readFile(file, 'utf8');
    const suspects = undeclaredImports(text, pkg, ALLOWED_IMPORTS);
    const missing = suspects.length ? confirmed(suspects, file, text) : suspects;
    if (missing.length) {
      return `${pkg.name}: ${file.slice(root.length + 1)} imports undeclared package(s): ${missing.join(', ')}. Declare as a dependency/peer or bundle it.`;
    }
  });
  problems.push(...findings.filter(Boolean));
}

if (problems.length) {
  console.error(`check-publishable-deps: ${problems.length} problem(s)\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}
console.log(`check-publishable-deps: ${dirs.length} package(s) OK`);
