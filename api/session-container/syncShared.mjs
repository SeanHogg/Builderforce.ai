/**
 * The session image's build context is this folder, so a module shared with another container is COPIED in at build time
 * (never re-written): `qa-container/browserSessionState.mjs` -> `sessionBrowserState.mjs` (gitignored). Run by
 * `buildPlugin.mjs` before the image build and by `pretest`/`prestart`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const SHARED_MODULES = [
  { from: path.join(here, '..', 'qa-container', 'browserSessionState.mjs'), to: path.join(here, 'sessionBrowserState.mjs') },
];

export function syncShared(modules = SHARED_MODULES) {
  for (const { from, to } of modules) fs.copyFileSync(from, to);
  return modules.map((m) => m.to);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) syncShared();
