/**
 * The ONE Drizzle-schema parser the migration guards share.
 *
 * `check-schema-drift.mjs` needs table → column NAMES; `check-migrations.mjs` needs
 * table → column TYPES (to verify a foreign key's column type matches the key it
 * points at). Both were about to parse `pgTable('x', { … })` with their own regex,
 * which is exactly the duplication that lets two guards disagree about what the
 * schema says. One parser, two consumers.
 *
 * Deliberately lexical — no TypeScript compilation, no imports of the app — because
 * these guards run in CI before anything is built.
 */
import { readFileSync } from 'node:fs';
import { collectSourceFiles, isNonTestTs } from '../../../scripts/lib/collectSourceFiles.mjs';

/** Every .ts file (minus tests) under `dir` — pgTable() declarations are NOT confined to schema.ts:
 *  finopsTables.ts, devexSurveys.ts and recommendationsEngine.ts each declare their
 *  own domain tables. Scanning only schema.ts made those tables invisible. */
export function collectSchemaFiles(dir) {
  return collectSourceFiles(dir, { match: isNonTestTs });
}

import { parseDrizzleText, parseReferencesText } from './drizzleTables.mjs';

export function parseDrizzleTables(srcDir) {
  return parseDrizzleText(collectSchemaFiles(srcDir).map(f => readFileSync(f, 'utf8')).join('\n'));
}

export function parseDrizzleReferences(srcDir) {
  return parseReferencesText(collectSchemaFiles(srcDir).map(f => readFileSync(f, 'utf8')).join('\n'));
}
