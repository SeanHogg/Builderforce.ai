/**
 * The licences of packages that lie as folders inside another one: `next/dist/compiled/react` is React with its own
 * LICENSE, and the bundler names only `next`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { packagePath } from './bundledPackages.mjs';
import { legalFiles, licenceFiles, tidy } from './packageNotices.mjs';

const manifestOf = (dir) => (existsSync(join(dir, 'package.json')) ? JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) : {});

/** @param {string[]} files  The bundled files, as real paths. */
export function nestedNotices(files) {
  const found = { notices: [], problems: [] };
  const seen = new Set();
  for (const file of files) {
    const root = packagePath(file)?.dir;
    if (!root) continue;
    for (let dir = dirname(file).replaceAll('\\', '/'); dir.length > root.length && !seen.has(dir); dir = dirname(dir)) {
      seen.add(dir);
      const { name = relative(root, dir).replaceAll('\\', '/'), version = null, license } = manifestOf(dir);
      const names = legalFiles(dir);
      const parent = manifestOf(root);
      if (names.length > 0) {
        found.notices.push({
          name, version, url: `https://www.npmjs.com/package/${parent.name}`, remarks: [`Inside ${parent.name} ${parent.version}.`],
          texts: names.map((legal) => tidy(readFileSync(join(dir, legal), 'utf8'))).filter(Boolean),
        });
      }
      // Only a package of its own declares a licence: an entry folder's manifest has none, or repeats the package's.
      if (license && name !== parent.name && licenceFiles(dir, names).length === 0) found.problems.push(`${name}, inside ${parent.name} ${parent.version}, declares ${license} and carries no licence file`);
    }
  }
  return found;
}
