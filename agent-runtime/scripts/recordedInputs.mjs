/**
 * What `tsdown` bundled, handed from its config (`tsdown.config.ts`) to the step that writes the notices
 * (`write-third-party-notices.ts`): the bundles are built in one process and the files copied into dist/ by later ones.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectInputs } from '../../scripts/lib/rollupInputs.mjs';

const DIR = fileURLToPath(new URL('../node_modules/.cache/third-party-notices/', import.meta.url));

const EXPECTED = 'builds.txt';

/** The plugin for every config: one file for each build, replacing those of the build before. `expected`: how many configs there are. */
export function recordInputs(expected, dir = DIR) {
  let builds = 0;
  return collectInputs((metafile) => {
    if (builds === 0) rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    if (builds === 0) writeFileSync(join(dir, EXPECTED), String(expected));
    writeFileSync(join(dir, `${builds++}.json`), JSON.stringify(metafile));
  });
}

/** The recorded metafiles. Throws unless there is one for each config: notices of some of the bundles would look complete. */
export function recordedInputs(dir = DIR) {
  let names = [];
  try { names = readdirSync(dir).filter((name) => name.endsWith('.json')).sort(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (names.length === 0) throw new Error(`No bundle is recorded in ${dir}: run tsdown first`);
  const expected = Number(readFileSync(join(dir, EXPECTED), 'utf8'));
  if (names.length !== expected) throw new Error(`${names.length} bundles are recorded in ${dir}, and tsdown.config.ts has ${expected} configs: run tsdown again`);
  return names.map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')));
}
