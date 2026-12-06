import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { sourcePackageAliases } from '../scripts/sourcePackages.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * The documents Worker's suite: its own route tests, plus the tests of the package it hosts — `packages/documents` has no
 * install of its own CI runs, and its libraries (pdf-lib, pptxgenjs) are not the api's, so its moved suites
 * (officeExport, pdfWriter, documentWatermark) run HERE, against the code they test. `zod` and the memory subpaths resolve
 * through the pinned-install alias onto this install, once.
 */
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  resolve: { alias: sourcePackageAliases(REPO_ROOT) },
  test: {
    include: ['src/**/*.test.ts', '../packages/documents/src/**/*.test.ts'],
    testTimeout: 20_000,
  },
});
