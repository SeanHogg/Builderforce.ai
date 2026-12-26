/**
 * The rule behind `check-copyleft-deps.mjs`: nothing an install of a published package brings is GPL, AGPL or LGPL.
 *
 * Which packages come from the lockfile's production tree, their licence from the installed `package.json` (pnpm's
 * lockfile holds none). So it needs an install; a package for another platform is not there to read and is counted.
 *
 * Limit: it believes the metadata. MISLABELLED lists the releases known to say something else than their code does.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { lockSection, productionSnapshots } from './pnpmLockfile.mjs';

/** Copyleft packages we ship knowingly: a name (`*` at the end matches the rest) → why that is fine. Keep it short. */
export const ACCEPTED = {
  '@img/sharp-libvips-*': 'LGPL: libvips as its own unmodified shared library, which the user can replace',
  '@img/sharp-win32-*': 'LGPL in part: the same libvips library, shipped inside the Windows package',
  '@img/sharp-wasm32': 'LGPL in part: libvips compiled to WebAssembly, installed only when asked for with cpu=wasm32',
};

/** Packages whose metadata names a permissive licence while copyleft code is compiled in: name → where that is shown. */
export const MISLABELLED = {
  'whatsapp-rust-bridge':
    'says MIT, but compiles in AGPL-3.0-only files of Signal (https://github.com/oxidezap/whatsapp-rust/issues/1828)',
};

/**
 * Whether every way to use a package under `licence` is copyleft. An SPDX expression: `OR` is our choice, so one
 * permissive side is enough; with `AND` (or two names side by side) one copyleft side is enough. Loose names
 * (`GPLv3`, `GNU LGPL`) count, and `/` is read as the `OR` older manifests mean by it.
 */
export function isCopyleft(licence) {
  if (/general\s+public\s+licen[cs]e/i.test(licence)) return true;
  const tokens = licence.replaceAll('/', ' OR ').match(/[()]|[^\s()]+/g) ?? [];
  const next = (word) => tokens[0]?.toUpperCase() === word;
  const either = () => {
    let result = both();
    while (next('OR')) {
      tokens.shift();
      const right = both();
      result = result && right;
    }
    return result;
  };
  const both = () => {
    let result = false;
    while (tokens.length > 0 && !next(')') && !next('OR')) {
      const token = tokens.shift();
      let found = /^[AL]?GPL/i.test(token);
      if (token === '(') {
        found = either();
        if (next(')')) tokens.shift();
      }
      result = result || found;
    }
    return result;
  };
  return either();
}

/** The licence a manifest declares as one expression, `null` when it declares none. A `licenses` list is a choice. */
export function declaredLicence(manifest) {
  const names = [manifest.license ?? manifest.licenses ?? []]
    .flat()
    .map((entry) => (typeof entry === 'string' ? entry : entry?.type))
    .filter(Boolean);
  return names.length === 0 ? null : names.map((name) => `(${name})`).join(' OR ');
}

const directories = (dir) => readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory());

/** `name@version` → the licence it declares, for every package in pnpm's store directory `node_modules/.pnpm`. */
export function installedLicences(root) {
  const licences = new Map();
  const store = join(root, 'node_modules', '.pnpm');
  for (const { name: slot } of directories(store)) {
    // A slot holds the package itself as a real directory, and links to its dependencies.
    const modules = slot === 'node_modules' ? null : join(store, slot, 'node_modules');
    if (modules === null) continue;
    for (const { name } of directories(modules)) {
      const packages = name.startsWith('@') ? directories(join(modules, name)).map((entry) => join(name, entry.name)) : [name];
      for (const path of packages.filter((entry) => entry !== '.bin')) {
        const manifest = JSON.parse(readFileSync(join(modules, path, 'package.json'), 'utf8'));
        licences.set(`${manifest.name}@${manifest.version}`, declaredLicence(manifest));
      }
    }
  }
  return licences;
}

/** The `name@version` of every lockfile package that is only for some platforms. */
function platformPackages(lockText) {
  const found = new Set();
  let key = null;
  for (const line of (lockSection(lockText, 'packages') ?? '').split('\n')) {
    const header = /^ {2}'?([^\s'].*?)'?:$/.exec(line);
    if (header) key = header[1];
    else if (/^ {4}(?:os|cpu|libc):/.test(line)) found.add(key);
  }
  return found;
}

/** The entry of `list` (keys as in ACCEPTED) that covers `name`. */
const entryFor = (list, name) =>
  Object.keys(list).find((key) => (key.endsWith('*') ? name.startsWith(key.slice(0, -1)) : name === key));

/**
 * @param {object} options
 * @param {string} options.lockText
 * @param {string} options.importer  Repo-relative directory of the published package.
 * @param {Map<string, string | null>} options.licences  From {@link installedLicences}.
 * @returns {{ checked: string[], problems: string[], accepted: string[], undeclared: string[], notInstalled: string[] }}
 *   `checked`: every package of the production tree. The rest are parts of it, all as `name@version`; `notInstalled`
 *   are those for other platforms, with what only they bring.
 */
export function copyleftProblems({ lockText, importer, licences, accepted = ACCEPTED, mislabelled = MISLABELLED }) {
  const idOf = (key) => key.split('(')[0];
  const tree = (follow) => new Set(productionSnapshots(lockText, importer, follow).map(([key]) => idOf(key)));
  const checked = [...tree()];
  const result = { checked, problems: [], accepted: [], undeclared: [], notInstalled: [] };
  const platform = platformPackages(lockText);
  const elsewhere = (id) => platform.has(id) && !licences.has(id);
  const installable = tree((key) => !elsewhere(idOf(key)));
  for (const id of checked) {
    const name = id.slice(0, id.indexOf('@', 1));
    const licence = licences.get(id);
    const lie = entryFor(mislabelled, name);
    if (lie) result.problems.push(`${id}: ${mislabelled[lie]}`);
    else if (entryFor(accepted, name)) result.accepted.push(id);
    else if (licence) {
      if (isCopyleft(licence)) result.problems.push(`${id}: ${licence}`);
    } else if (licences.has(id)) result.undeclared.push(id);
    else if (elsewhere(id) || !installable.has(id)) result.notInstalled.push(id);
    else result.problems.push(`${id}: not installed, so its licence is unknown (install every workspace package it comes from first)`);
  }
  return result;
}
