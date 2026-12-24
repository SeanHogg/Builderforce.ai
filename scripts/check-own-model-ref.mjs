#!/usr/bin/env node
/**
 * Own-model ref guard: the `tenant_model:` / `project_evermind:` prefixes are spelled ONLY in
 * `packages/model-artifact` (the ref grammar). The rules live in `scripts/lib/ownModelRef.mjs`
 * and are pinned by its test; this file only lists the repo's files and reports.
 *
 * Files come from `git ls-files --cached --others --exclude-standard` (ignored output skipped,
 * a new untracked copy still caught), with a filesystem walk as the fallback.
 *
 * Run from anywhere; it derives the repo root from its own location.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listRepoFiles } from './lib/repoFiles.mjs';
import { SKIP_DIRS } from './lib/skipDirs.mjs';
import { ownModelRefProblems } from './lib/ownModelRef.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const files = listRepoFiles(root, {
  pathspecs: ['*.ts', '*.tsx', '*.mts', '*.cts', '*.js', '*.mjs', '*.cjs'],
  skipDirs: SKIP_DIRS,
});

const problems = ownModelRefProblems({
  files,
  read: (rel) => {
    try {
      return readFileSync(path.join(root, rel), 'utf8');
    } catch (error) {
      // Deleted but still indexed: nothing to scan. Anything else is a real failure to read.
      if (error && error.code === 'ENOENT') return null;
      throw error;
    }
  },
});

if (problems.length > 0) {
  console.error(`Own-model ref: ${problems.length} spelling(s) outside packages/model-artifact.\n`);
  for (const p of problems) console.error(`  - ${p.file}:${p.line} spells ${p.spelling}`);
  console.error(
    '\nImport the prefix or the parser from "@builderforce/model-artifact" (TENANT_MODEL_PREFIX,\n' +
      'PROJECT_EVERMIND_PREFIX, formatTenantModelRef, parseModelRef, isOwnModelRef) instead of spelling it.',
  );
  process.exit(1);
}
console.log('Own-model ref: ok.');
