/**
 * The rule behind `check-license-files.mjs`: every package that can be published declares MIT and carries the root
 * LICENSE, word for word, so a copy keeps our notice and MIT gains or loses no condition. It also carries and ships
 * the root NOTICE.md, which says how to attribute.
 */
import { foldLineEndings, textSha256 } from './textHash.mjs';

/** sha256 of the root LICENSE with LF line endings. The text is pinned: changing the licence means changing this too. */
export const ROOT_LICENSE_SHA256 = '15a9fcb4b73240d97f28c505842dff8112669d38355e15bf8a2cb0ba98e56fc8';

/** Publishable packages that may lack our MIT licence: `package.json` path → the reason. Only for third-party code. */
export const EXCEPTIONS = {};

/**
 * Trees ported from another project: a package at or under the directory also carries that directory's
 * THIRD_PARTY_NOTICES, word for word, because our LICENSE cannot stand in for the upstream copyright notice.
 */
export const PORTED_TREES = ['agent-runtime/'];

const NOTICES = 'THIRD_PARTY_NOTICES';
const NOTICE = 'NOTICE.md';

/** Tracked third-party trees keep their own licences. */
const THIRD_PARTY = /(^|\/)vendor\//;

/** What is wrong with the text of one LICENSE, `null` when the file does not exist. */
export function licenseTextProblems(text) {
  if (text === null) return ['LICENSE is missing'];
  return textSha256(text) === ROOT_LICENSE_SHA256 ? [] : ['LICENSE is not the standard text of the root LICENSE'];
}

/**
 * @param {object} options
 * @param {string[]} options.files  Repo-relative POSIX paths; only `package.json` files are read.
 * @param {(file: string) => string | null} options.read  A file's text, `null` when it does not exist.
 * @param {Record<string, string>} [options.exceptions]
 * @param {string[]} [options.portedTrees]
 * @returns {{ checked: string[], publishable: { dir: string, manifest: object }[], problems: string[] }}
 *   The directories checked (`''` is the repo root), the packages among them that can be published, and what is wrong.
 */
export function licenseFileProblems({ files, read, exceptions = EXCEPTIONS, portedTrees = PORTED_TREES }) {
  const checked = [];
  const publishable = [];
  const problems = [];
  const unused = new Set(Object.keys(exceptions));
  /** The notices each ported tree's packages must carry, read once. */
  const notices = new Map();
  const noticesOf = (tree) => {
    if (!notices.has(tree)) notices.set(tree, read(`${tree}${NOTICES}`));
    return notices.get(tree);
  };
  const check = (dir, manifest) => {
    checked.push(dir);
    const report = (problem) => problems.push(`${dir || './'}: ${problem}`);
    licenseTextProblems(read(`${dir}LICENSE`)).forEach(report);
    const tree = portedTrees.find((prefix) => dir.startsWith(prefix));
    if (!tree) return;
    // npm always packs LICENSE, but any other file only when `files` names it (or there is no `files`).
    if (Array.isArray(manifest?.files) && !manifest.files.includes(NOTICES)) report(`"files" does not name ${NOTICES}`);
    const expected = noticesOf(tree);
    const actual = dir === tree ? expected : read(`${dir}${NOTICES}`);
    if (actual === null) report(`${NOTICES} is missing`);
    else if (expected !== null && foldLineEndings(actual) !== foldLineEndings(expected)) report(`${NOTICES} is not ${tree}${NOTICES}`);
  };
  // The repo's own LICENSE is the one everything without a declared licence falls under.
  check('');
  // One pass: each manifest is read once, and a LICENSE only beside one that can be published or declares MIT.
  for (const file of files) {
    if (!/(^|\/)package\.json$/.test(file) || THIRD_PARTY.test(file)) continue;
    const dir = file.slice(0, -'package.json'.length);
    const text = dir ? read(file) : null;
    if (text === null) continue;
    if (unused.delete(file)) continue;
    const manifest = JSON.parse(text);
    if (manifest.private !== true && manifest.license !== 'MIT') {
      problems.push(`${file}: "license" is ${JSON.stringify(manifest.license) ?? 'absent'}, not "MIT" (a package that is never published sets "private": true)`);
    }
    if (manifest.private !== true || manifest.license === 'MIT') check(dir, manifest);
    if (manifest.private !== true) publishable.push({ dir, manifest });
  }
  for (const file of unused) problems.push(`${file}: listed in EXCEPTIONS but no such manifest was read`);
  return { checked, publishable, problems };
}

/**
 * What is wrong with the attribution page: the root has one, and every publishable package carries and ships the same text.
 * @param {object} options
 * @param {{ dir: string, manifest: object }[]} options.publishable  From `licenseFileProblems`.
 * @param {(file: string) => string | null} options.read  A file's text, `null` when it does not exist.
 * @returns {string[]}
 */
export function noticeFileProblems({ publishable, read }) {
  const root = read(NOTICE);
  if (root === null) return [`./: ${NOTICE} is missing`];
  const expected = foldLineEndings(root);
  return publishable.flatMap(({ dir, manifest }) => {
    const problems = [];
    const text = read(`${dir}${NOTICE}`);
    if (text === null) problems.push(`${dir}: ${NOTICE} is missing`);
    else if (foldLineEndings(text) !== expected) problems.push(`${dir}: ${NOTICE} is not the root ${NOTICE}`);
    if (Array.isArray(manifest.files) && !manifest.files.includes(NOTICE)) problems.push(`${dir}: "files" does not name ${NOTICE}`);
    return problems;
  });
}
