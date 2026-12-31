#!/usr/bin/env node
/**
 * Licence guard: an install of a published package brings no GPL, AGPL or LGPL code.
 *
 *   node scripts/check-copyleft-deps.mjs <package-dir>...      (repo-relative, e.g. agent-runtime)
 *
 * Run it after an install of the package AND of every workspace package it links to: the licences are read from the
 * installed packages. That is why it is not part of `check-license-files.mjs`, which runs before any install. The rule
 * and its lists: `lib/copyleftDependencies.mjs`.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyleftProblems, installedLicences } from './lib/copyleftDependencies.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dirs = process.argv.slice(2);
if (dirs.length === 0) {
  console.error('usage: check-copyleft-deps.mjs <package-dir>...');
  process.exit(2);
}

const lockText = readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8');
const licences = installedLicences(root);
let failed = false;
for (const dir of dirs) {
  const importer = relative(root, resolve(root, dir)).split(sep).join('/');
  const { checked, problems, accepted, undeclared, notInstalled } = copyleftProblems({ lockText, importer, licences });
  const counts = `${checked.length} production package(s), ${accepted.length} accepted, ${undeclared.length} without a declared licence, ${notInstalled.length} for other platforms`;
  if (problems.length > 0) {
    failed = true;
    console.error(`check-copyleft-deps: ${importer}: ${problems.length} problem(s) (${counts})\n  - ${problems.join('\n  - ')}`);
  } else {
    console.log(`check-copyleft-deps: ${importer} OK (${counts})`);
  }
  if (undeclared.length > 0) console.log(`  without a declared licence: ${undeclared.join(', ')}`);
}
if (failed) {
  console.error('\nReplace or upgrade the package. Only a deliberate decision goes into ACCEPTED, with its reason.');
  process.exit(1);
}
