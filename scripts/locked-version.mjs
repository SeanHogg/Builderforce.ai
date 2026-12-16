#!/usr/bin/env node
/**
 * Print the exact version the root `pnpm-lock.yaml` locked for one project's direct dependency.
 *
 *   node scripts/locked-version.mjs <importer> <package>     e.g.  frontend wrangler
 *
 * Exits 1 (printing nothing to stdout) when the importer does not lock an exact registry version of it. Used where a
 * job must run the SAME tool version the lockfile installed without installing the project (release.yml deploy-frontend
 * pins wrangler this way). The reading is lib/pnpmLockfile.mjs.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lockedImporterVersion } from './lib/pnpmLockfile.mjs';

const [importer, name] = process.argv.slice(2);
if (!importer || !name) {
  console.error('usage: locked-version.mjs <importer> <package>');
  process.exit(2);
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const version = lockedImporterVersion(readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8'), name, importer);
if (!version) {
  console.error(`locked-version: pnpm-lock.yaml's ${importer} importer locks no exact ${name} version.`);
  process.exit(1);
}
console.log(version);
