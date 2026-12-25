/**
 * The decisions behind the generated notices (`packageNotices.mjs`), as data. An entry covers ONE package under the ONE
 * expression it declares, never a licence family, and the build fails when either changes. A licence that is not here is
 * not refused by us, it was never decided: ask before adding it, above all a copyleft one.
 */

/** Licences whose only condition for us is that their text and copyright notice go with the code. */
export const ACCEPTED = ['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'OFL-1.1', '0BSD', 'Zlib', 'Unicode-3.0', 'Unicode-DFS-2016'];

/**
 * Packages whose licence needed a decision.
 * `expression`: what package.json declares (`null`: nothing). `statement`: goes into the notice. `reason`: why it is fine.
 * `omit`: licence files that do not apply under this choice. `sha256`: the licence file the choice was read from.
 *
 * @type {Array<{ name: string, expression: string | null, statement: string, reason: string, omit?: string[], sha256?: string }>}
 */
export const CHOICES = [
  {
    name: 'dompurify', expression: '(MPL-2.0 OR Apache-2.0)', omit: ['LICENSE-MPL'],
    statement: 'Offered under MPL-2.0 or Apache-2.0; used here under the Apache License 2.0.',
    reason: 'It lets the user choose, and Apache-2.0 asks for the text and the notice only.',
  },
  {
    name: 'node-forge', expression: '(BSD-3-Clause OR GPL-2.0)',
    statement: 'Offered under BSD-3-Clause or GPL-2.0; used here under BSD-3-Clause.',
    reason: 'It lets the user choose, and BSD-3-Clause asks for the notice only.',
  },
  {
    name: 'robust-predicates', expression: 'Unlicense',
    statement: 'Released into the public domain under the Unlicense.',
    reason: 'The Unlicense asks for nothing; its text is included anyway.',
  },
  {
    name: '@repomix/tree-sitter-wasms', expression: 'Unlicense',
    statement: 'The build of the grammars is released under the Unlicense. Each grammar has its own licence, listed separately.',
    reason: 'The Unlicense covers the packaging only: every grammar we ship is in grammarNotices.mjs with its own text.',
  },
  {
    name: 'khroma', expression: null, sha256: '66b333b0f66759a0b710459e03f7029abe17f4358114a128d2c972e642961b49',
    statement: 'Licensed under MIT, by its licence file.',
    reason: 'package.json declares no licence, but the package ships the MIT text.',
  },
  {
    name: 'webgl-constants', expression: null, sha256: '0969fa65680b694452c2c65981df14af5c192da24f2b1f87bdd51d8ed24efcfa',
    statement: 'Licensed under MIT, by its licence file.',
    reason: 'package.json declares no licence, but the package ships the MIT text.',
  },
];

const raw = (repository, ref, path) => `https://github.com/${repository}/blob/${ref}/${path}`;

/** @typedef {{ name: string, version: string, remark?: string, texts: Array<{ file: string, url: string, sha256: string }> }} Supplied */

/**
 * The upstream texts (`noticeTexts/`) of packages published without a licence file, each for one version. For another
 * version: read the file at the commit that version was built from, then change `version`, `url` and `sha256` together.
 *
 * @type {Supplied[]}
 */
export const SUPPLIED = [
  {
    name: '@react-three/fiber', version: '9.8.2',
    texts: [{ file: 'react-three-fiber.txt', url: raw('pmndrs/react-three-fiber', 'v9.8.2', 'LICENSE'), sha256: '9c35b5de7b7493a707fffe4eb23bd2f7f449153c1911f7c6eefb4e591fd5349a' }],
  },
  {
    name: '@mlc-ai/web-runtime', version: '0.28.0-dev2',
    remark: 'The package does not say which commit it was built from; v0.28.dev0 is the tag closest to its version.',
    texts: [
      { file: 'tvm.txt', url: raw('apache/tvm', 'v0.28.dev0', 'LICENSE'), sha256: 'e62264b483aca7a9f8c1ac69388b476971b43975ced90ac11dbd9e9c530edb46' },
      { file: 'tvm-NOTICE.txt', url: raw('apache/tvm', 'v0.28.dev0', 'NOTICE'), sha256: '967cd2fb97712c43271e2b1c4f636c4d8823898869f0f76f65bf8a3232584f0f' },
    ],
  },
  {
    name: '@mlc-ai/web-tokenizers', version: '0.1.6',
    texts: [{ file: 'xgrammar.txt', url: raw('mlc-ai/tokenizers-cpp', 'd54e3683dc44d37163cf8e77c243b505e12a1616', 'LICENSE'), sha256: 'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4' }],
  },
  {
    name: '@mlc-ai/web-xgrammar', version: '0.1.27',
    texts: [
      { file: 'xgrammar.txt', url: raw('mlc-ai/xgrammar', 'ace2321a29471130f3f64fb1882741a5547c6f36', 'LICENSE'), sha256: 'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4' },
      { file: 'xgrammar-NOTICE.txt', url: raw('mlc-ai/xgrammar', 'ace2321a29471130f3f64fb1882741a5547c6f36', 'NOTICE'), sha256: '769c6907073c65801bfcfe3ce1c0e80bf0ae4e124e2769d4f026c038ad583c0f' },
    ],
  },
  {
    name: 'isarray', version: '1.0.0', remark: 'Its licence stands in the README.',
    texts: [{ file: 'isarray-README.txt', url: raw('juliangruber/isarray', '2a23a281f369e9ae06394c0fb4d2381355a6ba33', 'README.md'), sha256: 'ff138e683771b187f3629c383db72ee7d632009010a36d08e18e8d2a34222ec7' }],
  },
];

/**
 * What a package carries inside its own files without a source map or a word about it → the version of the package this
 * was read in. A new version of `inside` fails the build: look at what it was built from (its devDependencies) again.
 *
 * @type {Array<Supplied & { inside: { name: string, version: string } }>}
 */
export const CONTAINED = [
  {
    name: 'pdfjs-dist', version: '6.4.299', inside: { name: 'unpdf', version: '1.9.1' }, remark: 'Built into unpdf 1.9.1, which names it as ~6.4.299.',
    texts: [{ file: 'pdfjs.txt', url: raw('mozilla/pdf.js', 'v6.4.299', 'LICENSE'), sha256: '0d542e0c8804e39aa7f37eb00da5a762149dc682d7829451287e11b938e94594' }],
  },
];
