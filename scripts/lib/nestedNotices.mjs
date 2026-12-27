/**
 * The licences of packages that lie as folders inside another one: `next/dist/compiled/react` is React with its own
 * LICENSE, and the bundler names only `next`. They are held to the same decisions as an installed package.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { packagePath } from './bundledPackages.mjs';
import { declaredLicence, legalFiles, licenceDecision, licenceFiles, refusedReason, tidy } from './packageNotices.mjs';

const manifestOf = (dir) => (existsSync(join(dir, 'package.json')) ? JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) : {});

/**
 * @param {string[]} files  The bundled files, as real paths.
 * @param {{ choices?: object[], accepted?: string[], refused?: object[] }} [options]  For `licenceDecision`.
 */
export function nestedNotices(files, options) {
  const found = { notices: [], problems: [] };
  const seen = new Set();
  for (const file of files) {
    const root = packagePath(file)?.dir;
    if (!root) continue;
    for (let dir = dirname(file).replaceAll('\\', '/'); dir.length > root.length && !seen.has(dir); dir = dirname(dir)) {
      seen.add(dir);
      const nested = manifestOf(dir);
      const { name = relative(root, dir).replaceAll('\\', '/'), version = null, ...manifest } = nested;
      const license = declaredLicence(manifest);
      const names = legalFiles(dir);
      const parent = manifestOf(root);
      const licences = licenceFiles(dir, names);
      const inDir = (list) => list.map((legal) => join(dir, legal));
      // An entry folder's manifest repeats the package's name; the package itself was decided on already.
      const { choice, problems } = name !== parent.name && (license !== null || licences.length > 0 || (nested.name && refusedReason(name, version, options?.refused)))
        ? licenceDecision({ name, version, label: `${name} (inside ${parent.name} ${parent.version})`, expression: license, legal: inDir(names), licences: inDir(licences) }, options)
        : { problems: [] };
      found.problems.push(...problems);
      if (names.length > 0) {
        found.notices.push({
          name, version, url: `https://www.npmjs.com/package/${parent.name}`, remarks: [`Inside ${parent.name} ${parent.version}.`, ...(choice ? [choice.statement] : [])],
          texts: names.map((legal) => tidy(readFileSync(join(dir, legal), 'utf8'))).filter(Boolean),
        });
      }
      // Only a package of its own declares a licence: an entry folder's manifest has none, or repeats the package's.
      if (license && name !== parent.name && licences.length === 0) found.problems.push(`${name}, inside ${parent.name} ${parent.version}, declares ${license} and carries no licence file`);
    }
  }
  return found;
}
