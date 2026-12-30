#!/usr/bin/env node
/**
 * Licence guard: every package.json that declares MIT has a LICENSE beside it with our copyright line and MIT's
 * keep-this-notice condition, so whoever copies the package can keep them. Every package that can be published also
 * has the root NOTICE.md, which says how to attribute, and ships it. The rules live in
 * `scripts/lib/licenseFiles.mjs` and are pinned by its test; this file lists the repo's manifests and reports.
 *
 * The notices we ship and the upstream licences of the vendored trees are pinned by hash (`scripts/lib/pinnedTexts.mjs`).
 *
 * One `git ls-files`, then one read per manifest and one per LICENSE and NOTICE.md; the summary line prints the measured count.
 * Run from anywhere; it derives the repo root from its own location.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { licenseFileProblems, noticeFileProblems } from './lib/licenseFiles.mjs';
import { pinnedTextProblems } from './lib/pinnedTexts.mjs';
import { listRepoFiles } from './lib/repoFiles.mjs';
import { SKIP_DIRS } from './lib/skipDirs.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const startedAt = performance.now();
let reads = 0;

/** A file's text; `null` when it does not exist (also a tracked file deleted on disk). */
function read(file) {
  reads += 1;
  try {
    return readFileSync(join(root, file), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

const files = listRepoFiles(root, { pathspecs: ['*package.json'], skipDirs: SKIP_DIRS, emptyMeansUnknown: true });
const { checked, publishable, problems } = licenseFileProblems({ files, read });
problems.push(...pinnedTextProblems({ read }));
problems.push(...noticeFileProblems({ publishable, read }));

if (problems.length > 0) {
  console.error(`License files: ${problems.length} problem(s).\n  - ${problems.join('\n  - ')}`);
  console.error('\nCopy the root LICENSE and NOTICE.md into the package directory (and name NOTICE.md in its "files"), and agent-runtime/THIRD_PARTY_NOTICES over its copies.');
  process.exit(1);
}
const elapsed = Math.round(performance.now() - startedAt);
console.log(`License files: ok (${checked.length} LICENSE file(s); ${files.length} manifest(s) listed, ${reads} file read(s), ${elapsed} ms).`);
