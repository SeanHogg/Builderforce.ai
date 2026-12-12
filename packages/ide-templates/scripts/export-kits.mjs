/**
 * `node scripts/export-kits.mjs <outDir>` — the CLI: writes every starter kit, composed, to
 * `<outDir>/<name>/…` and a `<outDir>/scenarios.json` index (see `exportKits.mjs`). Nothing is published.
 * This file is always the entry, so there is no main-module check to get wrong on Windows paths.
 */
import path from 'node:path';
import { exportKits } from './exportKits.mjs';

const outDir = process.argv[2];
if (!outDir) {
  console.error('Usage: node scripts/export-kits.mjs <outDir>');
  process.exit(1);
}
try {
  const { count, issues } = await exportKits(outDir);
  for (const issue of issues) console.warn(`issue  ${issue}`);
  console.log(`Exported ${count} starter kits to ${path.resolve(outDir)}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
