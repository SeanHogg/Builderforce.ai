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
  {
    name: '@react-three/rapier', expression: null,
    statement: 'Licensed under MIT, by the licence file of its repository.',
    reason: 'package.json declares no licence, but its repository carries the MIT text at the commit the package was published from: https://github.com/pmndrs/react-three-rapier/blob/ae5c3fede5ca489fd7eaa8271e9d9c5eabc88e98/LICENSE',
  },
];

/**
 * Versions that must not be installed or bundled, both ends included, because of code inside them under a licence nobody
 * accepted. The package's own manifest does not show it, so the reason stands here.
 *
 * @type {Array<{ name: string, from: string, to: string, reason: string }>}
 */
export const REFUSED = [
  {
    name: 'isomorphic-git', from: '1.35.0', to: '1.44.15',
    reason: 'its path.join is a copied function marked LGPL-3.0-or-later (ZenFS), which nobody accepted; 1.44.16 has one from path-browserify (MIT) instead',
  },
];

/** A package whose texts were taken from what it published: `[noticeTexts file, sha256, path in the package]` each. */
export function published(name, version, texts, remark) {
  return { name, version, remark, texts: texts.map(([file, sha256, path]) => ({ file, url: `https://unpkg.com/${name}@${version}/${path}`, sha256 })) };
}

const LANGUAGE_SERVER = ['vscode-languageserver.txt', 'ec9ee83580841e8eb687aca9867f221503809ba6426c7f876ede17d91b9fcfd0', 'License.txt'];

const raw = (repository, ref, path) => `https://github.com/${repository}/blob/${ref}/${path}`;

/**
 * `declared`: for a package whose repository publishes no licence text either, what its manifest says and who made it.
 * `texts` is then empty, or the standard text of a licence that needs no copyright line in it.
 *
 * @typedef {{ name: string, version: string, remark?: string, declared?: { expression: string, by: string }, texts: Array<{ file: string, url: string, sha256: string }> }} Supplied
 */

/**
 * The upstream texts (`noticeTexts/`) of packages published without a licence file, one entry for each version. For another
 * version: read the file at the commit that version was built from, then change `version`, `url` and `sha256` together; one with `declared` may have a text by then.
 *
 * @type {Supplied[]}
 */
export const SUPPLIED = [
  {
    // drei's FaceLandmarker loads it. Rovr leaves it out (UNUSED_DREI_PARTS in clients/chrome/build.mjs).
    name: '@mediapipe/tasks-vision', version: '0.10.17', remark: 'It declares Apache-2.0. MediaPipe has no tag v0.10.17; the text is the same in v0.10.15 and v0.10.18.',
    texts: [{ file: 'mediapipe.txt', url: raw('google-ai-edge/mediapipe', 'v0.10.18', 'LICENSE'), sha256: '8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8' }],
  },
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
  {
    name: 'yoga-layout', version: '3.2.1',
    texts: [{ file: 'yoga.txt', url: raw('facebook/yoga', 'v3.2.1', 'LICENSE'), sha256: '52412d7bc7ce4157ea628bbaacb8829e0a9cb3c58f57f99176126bc8cf2bfc85' }],
  },
  {
    name: '@lit-labs/ssr-dom-shim', version: '1.6.0',
    texts: [{ file: 'lit-ssr-dom-shim.txt', url: raw('lit/lit', '@lit-labs/ssr-dom-shim@1.6.0', 'LICENSE'), sha256: '45d31799d0db956cc3eb5469346abbd9b7025babc5ff29fab10d7095da992ef1' }],
  },
  {
    name: 'drizzle-orm', version: '0.45.4',
    texts: [{ file: 'drizzle-orm.txt', url: raw('drizzle-team/drizzle-orm', '0.45.4', 'LICENSE'), sha256: 'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4' }],
  },
  {
    name: 'fastdom', version: '1.0.12', remark: 'Its licence stands in the README.',
    texts: [{ file: 'fastdom-README.txt', url: 'https://unpkg.com/fastdom@1.0.12/README.md', sha256: 'cc5669ab6f7741bb061c8a7244addc8e3af1f84ec7d2445744b59d0169a87d11' }],
  },
  {
    name: 'strictdom', version: '1.0.1', remark: 'Its licence stands in the README.',
    texts: [{ file: 'strictdom-README.txt', url: raw('wilsonpage/strictdom', 'a3bbf19013ecc9c9d165dd4ed89e94757161443e', 'README.md'), sha256: '9280accadb9c4d0aa2de2b304da7f477eacb0823504964b71370eb7ab99c202d' }],
  },
  {
    name: '@schummar/icu-type-parser', version: '1.21.5',
    texts: [{ file: 'icu-type-parser.txt', url: raw('schummar/schummar-translate', 'de1cde15a76f4f60874dbe9b7c5395ae2d38b610', 'LICENSE'), sha256: '872f31f366abf7225ef12fc28320977c6287ed01f6569f40070a48ac890186dd' }],
  },
  {
    name: '@react-three/rapier', version: '2.2.0',
    texts: [{ file: 'react-three-rapier.txt', url: raw('pmndrs/react-three-rapier', 'ae5c3fede5ca489fd7eaa8271e9d9c5eabc88e98', 'LICENSE'), sha256: 'cd14add33d47bcecae9fed5559224ae135c5ec41e1d3a126601f5fbd82291834' }],
  },
  {
    name: '@dimforge/rapier3d-compat', version: '0.19.2',
    texts: [{ file: 'rapier.txt', url: raw('dimforge/rapier.js', 'f072e6efa75f4f61a290bd0b58b61c443685ec01', 'LICENSE'), sha256: '4c05555705e3efde601fb1252ae48f1d63992af8a8fb8947745b7fa834e8f519' }],
  },
  {
    name: 'onnxruntime-web', version: '1.22.0-dev.20250409-89f8206ba4',
    texts: [
      { file: 'onnxruntime.txt', url: raw('microsoft/onnxruntime', '89f8206ba4', 'LICENSE'), sha256: '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c' },
      { file: 'onnxruntime-1.22.0-dev-ThirdPartyNotices.txt', url: raw('microsoft/onnxruntime', '89f8206ba4', 'ThirdPartyNotices.txt'), sha256: 'e9e90971a8e75a9a8ac0c6412e29c1202d079998389915aa485f46c816c3b4cc' },
    ],
  },
  {
    name: 'onnxruntime-common', version: '1.22.0-dev.20250409-89f8206ba4',
    texts: [{ file: 'onnxruntime.txt', url: raw('microsoft/onnxruntime', '89f8206ba4', 'LICENSE'), sha256: '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c' }],
  },
  {
    name: 'onnxruntime-web', version: '1.27.0',
    texts: [
      { file: 'onnxruntime.txt', url: raw('microsoft/onnxruntime', 'v1.27.0', 'LICENSE'), sha256: '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c' },
      { file: 'onnxruntime-1.27.0-ThirdPartyNotices.txt', url: raw('microsoft/onnxruntime', 'v1.27.0', 'ThirdPartyNotices.txt'), sha256: '0e07b95f3a8d6230037707c5c4a2b554d12c4cb67369669ac255635528ffcee2' },
    ],
  },
  {
    name: 'onnxruntime-common', version: '1.27.0',
    texts: [{ file: 'onnxruntime.txt', url: raw('microsoft/onnxruntime', 'v1.27.0', 'LICENSE'), sha256: '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c' }],
  },
  {
    name: 'onnxruntime-web', version: '1.31.1',
    texts: [
      { file: 'onnxruntime.txt', url: raw('microsoft/onnxruntime', 'v1.31.1', 'LICENSE'), sha256: '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c' },
      { file: 'onnxruntime-1.31.1-ThirdPartyNotices.txt', url: raw('microsoft/onnxruntime', 'v1.31.1', 'ThirdPartyNotices.txt'), sha256: '143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3' },
    ],
  },
  {
    name: 'onnxruntime-common', version: '1.31.1',
    texts: [{ file: 'onnxruntime.txt', url: raw('microsoft/onnxruntime', 'v1.31.1', 'LICENSE'), sha256: '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c' }],
  },
  {
    name: 'rrweb', version: '2.1.7',
    texts: [{ file: 'rrweb.txt', url: raw('rrweb-io/rrweb', 'a9cb69272522e677522f9a2f2eb8ac43fbf9efcb', 'LICENSE'), sha256: 'e49e62397b603438476e0d6b5ca3b6e6d4f23a80594e596aff29ac04fa3e1b1c' }],
  },
  {
    name: '@rrweb/types', version: '2.2.2',
    texts: [{ file: 'rrweb.txt', url: raw('rrweb-io/rrweb', '801c984d205bfab0f162d775b38033bd09c86b7a', 'LICENSE'), sha256: 'e49e62397b603438476e0d6b5ca3b6e6d4f23a80594e596aff29ac04fa3e1b1c' }],
  },
  {
    name: '@rrweb/utils', version: '2.2.2',
    texts: [{ file: 'rrweb.txt', url: raw('rrweb-io/rrweb', '801c984d205bfab0f162d775b38033bd09c86b7a', 'LICENSE'), sha256: 'e49e62397b603438476e0d6b5ca3b6e6d4f23a80594e596aff29ac04fa3e1b1c' }],
  },
  {
    name: 'rrdom', version: '2.2.2',
    texts: [{ file: 'rrweb.txt', url: raw('rrweb-io/rrweb', '801c984d205bfab0f162d775b38033bd09c86b7a', 'LICENSE'), sha256: 'e49e62397b603438476e0d6b5ca3b6e6d4f23a80594e596aff29ac04fa3e1b1c' }],
  },
  {
    name: 'rrweb-snapshot', version: '2.2.2',
    texts: [{ file: 'rrweb.txt', url: raw('rrweb-io/rrweb', '801c984d205bfab0f162d775b38033bd09c86b7a', 'LICENSE'), sha256: 'e49e62397b603438476e0d6b5ca3b6e6d4f23a80594e596aff29ac04fa3e1b1c' }],
  },
  {
    name: 'remark-math', version: '6.0.0',
    texts: [{ file: 'remark-math.txt', url: raw('remarkjs/remark-math', 'd5d0660b150810a535bbb07eac6cc96a4510aa24', 'license'), sha256: 'cb992262f361a5359e6771c28740d33c7041e15332ae8537fae40538992591a9' }],
  },
  {
    name: 'rehype-katex', version: '7.0.1',
    texts: [{ file: 'remark-math.txt', url: raw('remarkjs/remark-math', '88a9497e1ede93b958237c85edbf5651faeca7af', 'license'), sha256: 'cb992262f361a5359e6771c28740d33c7041e15332ae8537fae40538992591a9' }],
  },
  { name: 'diff3', version: '0.0.3', declared: { expression: 'MIT', by: 'Tyler Wanek' }, texts: [] },
  { name: 'minimisted', version: '2.0.1', declared: { expression: 'MIT', by: 'Yoshiya Hinosawa' }, texts: [] },
  { name: 'gearhash-jit', version: '1.0.2', declared: { expression: 'MIT', by: 'coyotte508 (its publisher on npm; the package names no author)' }, texts: [] },
  {
    name: 'clean-git-ref', version: '2.0.1', declared: { expression: 'Apache-2.0', by: 'Eli White' },
    texts: [{ file: 'apache-2.0.txt', url: 'https://www.apache.org/licenses/LICENSE-2.0.txt', sha256: 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30' }],
  },
];

/**
 * Source map entries outside their package that name no package, read by a person: the package's own sources, which lie
 * outside its published folder in its repository. Any other one stops the build, also one that leaves `prefix` again.
 *
 * `folder`: the name such a source gets when a linked package's map points to it. No package of that name exists.
 *
 * @type {Array<{ name: string, prefix: string, folder?: string }>}
 */
export const UNREAD_SOURCES = [
  // Our private packages next to it (interaction-contract, write-outbox), built in from this repository.
  { name: '@seanhogg/builderforce-insights', prefix: '../../packages/' },
  { name: 'drizzle-orm', prefix: '../../../src/' },
  // Private packages of Babel's repository, built into its parser under the same LICENSE.
  { name: '@babel/parser', prefix: '../../babel-helper-', folder: '@babel/babel-helper-' },
  // vscode-uri's own bundle, which langium brings in (CONTAINED).
  { name: '@mermaid-js/parser', prefix: 'webpack://LIB/' },
  { name: '@xterm/addon-fit', prefix: 'webpack://FitAddon/' },
  { name: '@xterm/addon-web-links', prefix: 'webpack://WebLinksAddon/' },
  { name: '@dimforge/rapier3d-compat', prefix: '../gen3d/gen3d/' },
  { name: 'three-stdlib', prefix: '../../src/' },
  // onnxruntime-common, in the same repository under the same licence.
  { name: 'onnxruntime-web', prefix: '../../common/lib/' },
  // FormatJS' maps count from a folder above the published one.
  ...['@formatjs/fast-memoize', '@formatjs/icu-messageformat-parser', '@formatjs/icu-skeleton-parser', 'intl-messageformat'].map((name) => ({ name, prefix: '../' })),
];

/**
 * What a package carries inside its own files without a source map or a word about it → the version of the package this
 * was read in. A new version of `inside` fails the build: look at what it was built from (its source maps, its
 * devDependencies) again.
 *
 * @type {Array<Supplied & { inside: { name: string, version: string } }>}
 */
export const CONTAINED = [
  {
    // Its browser build and esbuild.wasm: Go's wasm_exec.js, and the Go runtime and library the program is compiled with.
    name: 'Go', version: '1.23.1', inside: { name: 'esbuild-wasm', version: '0.24.2' }, remark: 'The Go version is the one esbuild.wasm names.',
    texts: [{ file: 'go.txt', url: raw('golang/go', 'go1.23.1', 'LICENSE'), sha256: '2d36597f7117c38b006835ae7f537487207d8ec407aa9d9980794b2030cbc067' }],
  },
  // Tables FormatJS generates from Unicode's data and builds into its parser; its repository names the version at each tag.
  ...[['3.5.16', '48.2.0', 'b49d0e9f8ead51ca8b7df6fec89cc3ae6809198b4b9d43c74216da0118f23f5b'], ['3.5.23', '49.0.0', '65eb33419e22a297550a811b5b535f5e532f9a7e0114b516c0ea18afd53c3804']].flatMap(([parser, cldr, sha256]) =>
    ['@formatjs_generated/cldr.core', '@formatjs_generated/unicode'].map((name) => ({
      name, version: null, inside: { name: '@formatjs/icu-messageformat-parser', version: parser }, remark: `Generated by FormatJS from Unicode's data (cldr-core ${cldr}, Unicode 17.0.0).`,
      texts: [{ file: `cldr-${cldr}.txt`, url: `https://unpkg.com/cldr-core@${cldr}/LICENSE`, sha256 }],
    }))),
  // Mermaid's parser: the versions stand in its source maps, except the last two (vscode-uri's bundle names only itself).
  ...[['1.2.0', '4.2.0'], ['1.2.1', '4.2.1']].flatMap(([parser, langium]) => [
    published('langium', langium, [['langium.txt', '599bf70b4e55f06250571d103dbd8441e0c47cb7f858c0147ca312ce38e9ef2a', 'LICENSE']]),
    published('chevrotain-allstar', '0.3.1', [['chevrotain-allstar.txt', '61a510d06eccead56b802d9919e0575f0bbdd9dbdd35b886fb83e2ec391126e5', 'LICENSE']]),
    ...['chevrotain', '@chevrotain/gast', '@chevrotain/regexp-to-ast', '@chevrotain/utils']
      .map((name) => published(name, '11.1.2', [['apache-2.0.txt', 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30', 'LICENSE.txt']])),
    ...[['vscode-jsonrpc', '8.2.0'], ['vscode-languageserver-types', '3.17.5'], ['vscode-languageserver-textdocument', '1.0.12']]
      .map(([name, version]) => published(name, version, [LANGUAGE_SERVER, ['vscode-languageserver-ThirdPartyNotices.txt', 'a89123562fe364dc8e969e85614eb6c1f8452afe131d6e42bd1314bb2d092b04', 'thirdpartynotices.txt']])),
    published('vscode-languageserver-protocol', '3.17.5', [LANGUAGE_SERVER, ['vscode-languageserver-protocol-ThirdPartyNotices.txt', '9265d27cf75775aa5ae19c5ba01846fb70ecd5121f8c39c81bef7e03f007072c', 'thirdpartynotices.txt']]),
    published('vscode-uri', '3.1.0', [['vscode-uri.txt', 'c669138cb1eb01fbb745e8e460b291e4f2869c14a40061390b6095d845ed4c82', 'LICENSE.md']], 'Langium asks for ~3.1.0.'),
    published('path-browserify', '1.0.1', [['path-browserify.txt', 'a22b9d5763f574e5db347c30acc0b33eaf4846767c03d2e27d012e864e79a824', 'LICENSE']], 'Inside vscode-uri, which asks for ^1.0.1.'),
  ].map((entry) => ({ ...entry, inside: { name: '@mermaid-js/parser', version: parser } }))),
  ...[['11.16.1', '4.1.1'], ['11.17.2', '4.3.0']].map(([mermaid, yaml]) => ({
    ...published('js-yaml', yaml, [['js-yaml.txt', 'a07bc24468b9654ce76a547d47a2db282d07733b715db4c73a98bd63961f9550', 'LICENSE']]), inside: { name: 'mermaid', version: mermaid },
  })),
  {
    name: 'pdfjs-dist', version: '6.4.299', inside: { name: 'unpdf', version: '1.9.1' }, remark: 'Built into unpdf 1.9.1, which names it as ~6.4.299.',
    texts: [{ file: 'pdfjs.txt', url: raw('mozilla/pdf.js', 'v6.4.299', 'LICENSE'), sha256: '0d542e0c8804e39aa7f37eb00da5a762149dc682d7829451287e11b938e94594' }],
  },
];

/**
 * Scripts copied into our sources, by the sha256 of the file (line endings folded): another file under the same name fails
 * the build until its version and licence are read again.
 *
 * @type {Array<Supplied & { script: string, scriptSha256: string }>}
 */
export const VENDORED = [
  {
    script: 'highlight.min.js', scriptSha256: '837a6fa5b0c736b52bbde2b2b6190f305da3fc9ed41681db5321507057b5c846', name: 'highlight.js', version: '11.9.0',
    texts: [{ file: 'highlightjs.txt', url: raw('highlightjs/highlight.js', '11.9.0', 'LICENSE'), sha256: '6c081431591d9df696c82dc598fe1423765b8a299b200ed00b281afd0f64c490' }],
  },
  {
    script: 'marked.min.js', scriptSha256: '74c9f2e02c180c3e6caa09881a0b24032c86473af90acb1c87b6dc7255d491dd', name: 'marked', version: '15.0.4',
    texts: [{ file: 'marked.txt', url: raw('markedjs/marked', 'v15.0.4', 'LICENSE.md'), sha256: '8e3a3f82f59a60958f56ca08f445647c32a4733dc7ca6c2c46f6eb898471ab9c' }],
  },
];
