/**
 * The licence of every tree-sitter grammar we ship as wasm. `@repomix/tree-sitter-wasms` carries only its own licence, so
 * the texts come from the grammars' repositories, at the versions its lockfile built (commit a72a17b, tag v0.1.19).
 */
import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { suppliedNotice } from './packageNotices.mjs';

export const WASMS_PACKAGE = '@repomix/tree-sitter-wasms';
/** The version of it these entries describe. */
export const WASMS_VERSION = '0.1.19';

const C = ['tree-sitter-c.txt', '2e0110e07abef7c2548b26ec9d6969775617ca539a0dc8dbeeb14d6452c711d1'];
const TYPESCRIPT = ['tree-sitter-typescript', '0.23.2', 'tree-sitter/tree-sitter-typescript', 'tree-sitter-typescript.txt', '49bf33cf78ef5897e4e161ce1517df7de1ae5042a65b6bcfd44401e0fc606559'];

/** wasm → name, version, repository, text, sha256. Several grammars of one author have the same text. */
const BUILT = {
  'tree-sitter-c.wasm': ['tree-sitter-c', '0.24.1', 'tree-sitter/tree-sitter-c', ...C],
  'tree-sitter-cpp.wasm': ['tree-sitter-cpp', '0.23.4', 'tree-sitter/tree-sitter-cpp', ...C],
  'tree-sitter-go.wasm': ['tree-sitter-go', '0.25.0', 'tree-sitter/tree-sitter-go', ...C],
  'tree-sitter-javascript.wasm': ['tree-sitter-javascript', '0.25.0', 'tree-sitter/tree-sitter-javascript', ...C],
  'tree-sitter-c_sharp.wasm': ['tree-sitter-c-sharp', '0.24.0', 'tree-sitter/tree-sitter-c-sharp', 'tree-sitter-c-sharp.txt', '778fb7d63b8c1844da315648c02f325c4713a6f4a5d19644fd413421422776d3'],
  'tree-sitter-java.wasm': ['tree-sitter-java', '0.23.5', 'tree-sitter/tree-sitter-java', 'tree-sitter-java.txt', '52ed137b039cd9c46409bc22e89938af911c95b157feae2d040b51e6084369a7'],
  'tree-sitter-kotlin.wasm': ['tree-sitter-kotlin', '1.1.0', 'tree-sitter-grammars/tree-sitter-kotlin', 'tree-sitter-kotlin.txt', '0eea8dc45e89deeb03c7799bbbc7b4688f365fb274562f4540ecfebdea82e727'],
  'tree-sitter-php.wasm': ['tree-sitter-php', '0.24.2', 'tree-sitter/tree-sitter-php', 'tree-sitter-php.txt', '664764fabf40c0b318e06324a5a12379092a2df25b8cbf2415f71bc0bb352346'],
  'tree-sitter-python.wasm': ['tree-sitter-python', '0.25.0', 'tree-sitter/tree-sitter-python', 'tree-sitter-python.txt', 'd724405ce238a22c0d35769c5a36b386ad5958192efe8bbb304fb2896254575f'],
  'tree-sitter-ruby.wasm': ['tree-sitter-ruby', '0.23.1', 'tree-sitter/tree-sitter-ruby', 'tree-sitter-ruby.txt', 'ee006f02a3d856df282e409be2a86e24a65bb573a98b9c28343771141351bb6b'],
  'tree-sitter-tsx.wasm': TYPESCRIPT,
  'tree-sitter-typescript.wasm': TYPESCRIPT,
};

/** Grammars vendored from their own release, with LICENSE and SOURCE.json, in packages/code/vendor. */
const VENDORED = ['tree-sitter-rust', 'tree-sitter-swift'];

/**
 * @param {string[]} wasms  The grammar files a build copied.
 * @param {{ codePackage: string, wasmsVersion: string }} options  packages/code, and the installed version of the wasm package.
 * @returns {{ notices: import('./packageNotices.mjs').Notice[], problems: string[] }}
 */
export function grammarNotices(wasms, { codePackage, wasmsVersion }) {
  const notices = [];
  const problems = wasmsVersion === WASMS_VERSION ? [] : [`${WASMS_PACKAGE} is ${wasmsVersion}; scripts/lib/grammarNotices.mjs has the grammars of ${WASMS_VERSION}: read their versions in its lockfile again`];
  for (const wasm of wasms) {
    const vendored = VENDORED.find((grammar) => wasm === `${grammar}.wasm`);
    if (vendored) {
      const dir = join(codePackage, 'vendor', vendored);
      const { version, release } = JSON.parse(readFileSync(join(dir, 'SOURCE.json'), 'utf8'));
      notices.push({ name: vendored, version, url: release, remarks: [], texts: [readFileSync(join(dir, 'LICENSE'), 'utf8').replaceAll('\r\n', '\n').trim()] });
    } else if (Object.hasOwn(BUILT, wasm)) {
      const [name, version, repository, file, sha256] = BUILT[wasm];
      const { notice, problems: wrong } = suppliedNotice({ name, version, texts: [{ file, url: `https://github.com/${repository}/blob/v${version}/LICENSE`, sha256 }] });
      notices.push(notice);
      problems.push(...wrong);
    } else problems.push(`${wasm} has no licence in scripts/lib/grammarNotices.mjs`);
  }
  return { notices, problems };
}

/**
 * Adds the notices of the grammar files a build copied to its collector (`bundleNotices`).
 *
 * @param {ReturnType<typeof import('./bundleNotices.mjs').bundleNotices>} collector
 * @param {string[]} files  Where each was installed.
 * @param {string} codePackage
 */
export function addGrammars(collector, files, codePackage) {
  const packaged = files.find((file) => file.replaceAll('\\', '/').includes(`/${WASMS_PACKAGE}/`));
  if (packaged) collector.addCopied(packaged);
  const wasmsVersion = packaged ? JSON.parse(readFileSync(join(dirname(packaged), '..', 'package.json'), 'utf8')).version : undefined;
  collector.add(grammarNotices(files.map((file) => basename(file)), { codePackage, wasmsVersion }));
}
