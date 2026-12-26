/**
 * What `tsdown` bundled, handed from its config (`tsdown.config.ts`) to the step that writes the notices
 * (`write-third-party-notices.ts`): the bundles are built in one process and the files copied into dist/ by later ones.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectInputs } from '../../scripts/lib/rollupInputs.mjs';

const DIR = fileURLToPath(new URL('../node_modules/.cache/third-party-notices/', import.meta.url));

/** The plugin for every config: one file for each build, replacing those of the build before. */
export function recordInputs(dir = DIR) {
  let builds = 0;
  return collectInputs((metafile) => {
    if (builds === 0) rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${builds++}.json`), JSON.stringify(metafile));
  });
}

/** The recorded metafiles. Throws when there are none: notices of nothing would look complete. */
export function recordedInputs(dir = DIR) {
  let names = [];
  try { names = readdirSync(dir).sort(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (names.length === 0) throw new Error(`No bundle is recorded in ${dir}: run tsdown first`);
  return names.map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')));
}
