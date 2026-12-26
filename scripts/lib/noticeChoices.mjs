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
  // React as Next builds it in (next/dist/compiled).
  ...['react-builtin', 'react-dom-builtin', 'react-server-dom-webpack-builtin', 'scheduler-builtin'].map((name) => ({
    name, expression: null, sha256: 'da6d3703ed11cbe42bd212c725957c98da23cbff1998c05fa4b3d976d1a58e93',
    statement: 'Licensed under MIT, by its licence file.',
    reason: 'Its manifest declares no licence, but its folder holds the MIT text of React.',
  })),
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

/** The parts read in one version of a package, as entries for CONTAINED. */
const within = (name, version, parts) => parts.map((part) => ({ ...part, inside: { name, version } }));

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
  // Found by reading the packages without a source map (UNMAPPED in unmappedPackages.mjs).
  ...within('@huggingface/hub', '2.17.11', [
    { name: 'hash-wasm', version: null, remark: 'Its SHA-256, by Aleksey Kravchenko.', texts: [{ file: 'hash-wasm.txt', url: 'https://unpkg.com/@huggingface/hub@2.17.11/src/vendor/hash-wasm/LICENSE', sha256: '9e418029853ad24c1ac23dff322e9bf6900e89a2b753ef86e1c69ff5bb04e85d' }, { file: 'rhash-sha256.txt', url: 'https://unpkg.com/@huggingface/hub@2.17.11/src/vendor/hash-wasm/sha256.c', sha256: 'a26eb88ba874fcfd93eaaeb7cf0ff7a2284f336f795de2fc57aa2880355e053a' }] },
    { name: 'lz4js', version: null, texts: [{ file: 'lz4js.txt', url: 'https://unpkg.com/@huggingface/hub@2.17.11/src/vendor/lz4js/LICENSE', sha256: '217a7e74acab5d176f90cdc3b8f692d391e5df383f5026d73bc131576ee132d0' }] },
    { name: 'Emscripten', version: '3.1.55', remark: 'Compiled the WebAssembly and made its loader.', texts: [{ file: 'emscripten.txt', url: raw('emscripten-core/emscripten', '3.1.55', 'LICENSE'), sha256: '620a78084fc7ca97c0b5dea9abf891f3ffcadfdbf305276f099c9c4e12fc1d86' }] },
  ]),
  ...within('@react-three/fiber', '9.8.2', [published('react-reconciler', '0.34.0', [['react.txt', 'da6d3703ed11cbe42bd212c725957c98da23cbff1998c05fa4b3d976d1a58e93', 'LICENSE']])]),
  ...within('@xyflow/system', '0.0.84', [published('d3-ease', '3.0.1', [['d3-ease.txt', 'b989d9085148d21ff64a75e14462aefa06b2589a55553b07b1460c70081c7d08', 'LICENSE']], 'Its cubic easing.')]),
  ...within('@xterm/xterm', '5.5.0', [{ name: 'Fabrice Bellard\'s terminal for jslinux', version: null, remark: 'xterm.js was forked from it. Its notice stands in the source file.', texts: [{ file: 'xterm-css.txt', url: 'https://unpkg.com/@xterm/xterm@5.5.0/css/xterm.css', sha256: 'f18c60ef467344d9886e3c0782be05af9216902c9a8206e0cfca2c389d3c63cf' }] }]),
  ...within('d3-array', '3.2.5', [published('quickselect', '2.0.0', [['quickselect.txt', '597034cb7c11c916ad407344ea99a0b08e3c443a6b4421460f1d23c411c69707', 'LICENSE']])]),
  ...within('@upsetjs/venn.js', '2.0.0', [published('fmin', '0.0.4', [['fmin.txt', 'e4503e78185bff178d3ee91835f082d05771da1b3a2d795f17e03a40251bab77', 'LICENSE']])]),
  ...within('roughjs', '4.6.6', [
    published('hachure-fill', '0.5.2', [['hachure-fill.txt', '5e807b516a9be9229ed459880bf353a336e2d947867247290680d437017be391', 'LICENSE']]),
    published('path-data-parser', '0.1.0', [['path-data-parser.txt', 'e9754a00aebde654e80f40bcf41dab667d6a41dfbbd2912bcf14fb07d468bf71', 'LICENSE']]),
    published('points-on-curve', '0.2.0', [['path-data-parser.txt', 'e9754a00aebde654e80f40bcf41dab667d6a41dfbbd2912bcf14fb07d468bf71', 'LICENSE']]),
    published('points-on-path', '0.2.1', [['points-on-path.txt', 'b6fc1f7f1d96a48bc97176f3dcef959e364c5c17ba44167511de421500a86c6c', 'LICENSE']]),
  ]),
  ...within('cytoscape', '3.35.1', [
    published('lodash', '4.17.21', [['lodash.txt', 'f71e8ed126b46346494aad5486874cd8f0aafe95092ed67d2e3cb6110f939abc', 'LICENSE']]),
    published('heap', '0.2.7', [['heap.txt', 'e78f28382ac236a42dcbc16caaaaf2e76da55ddc67053a8bcb3aabdfc72df9cc', 'LICENSE']]),
    { name: 'Thenable', version: '1.0.7', remark: 'Its licence stands in the README.', texts: [{ file: 'thenable-README.txt', url: raw('rse/thenable', 'master', 'README.md'), sha256: '919f842b87ae9c8fe7316f5995d44756a657ca9911183ef790bbd9ad905c73ad' }] },
    published('bezier-easing', '1.0.0', [['bezier-easing.txt', '32bfd1097d45b41ca6792bf07b389b26ee4045e7f7db28349f4199eef889c516', 'LICENSE']]),
    { name: 'Framer.js', version: null, remark: 'Its spring function, adapted.', texts: [{ file: 'framer.txt', url: raw('koenbok/Framer', 'master', 'LICENSE'), sha256: '298012b8b6c965d489221b5b79be5f77ca2027ec65d47a80b16b73812cb60a46' }] },
    published('gl-matrix', '3.4.3', [['gl-matrix.txt', 'f87e6877ea01390f34e32b1a618c3e5a718d0d57c4730d8195681419bcdc64d3', 'LICENSE.md']], 'cytoscape asks for ^3.4.3.'),
  ]),
  ...within('layout-base', '2.0.1', [{ name: 'JamaJS', version: null, remark: 'Its singular value decomposition, changed.', texts: [{ file: 'jamajs.txt', url: raw('dragonfly-ai/JamaJS', 'master', 'LICENSE'), sha256: 'c6596eb7be8581c18be736c846fb9173b69eccf6ef94c5135893ec56bd92ba08' }] }]),
  ...within('node-forge', '1.4.4', [
    { name: 'jsbn', version: null, remark: 'Its notice stands in the source file.', texts: [{ file: 'forge-jsbn.txt', url: raw('digitalbazaar/forge', 'v1.4.4', 'lib/jsbn.js'), sha256: '3bf58ee79680902bf77583fbbb963e833bc32ad33f734da467b54111e5a90ea5' }] },
    { name: 'jsjws and RSAES-OAEP.js', version: null, remark: 'Its notice stands in the source file.', texts: [{ file: 'forge-pkcs1.txt', url: raw('digitalbazaar/forge', 'v1.4.4', 'lib/pkcs1.js'), sha256: '3e14ca7dd3cf2399c2ef64e8726dd929ac72a26913fdb29d65decdf6c5fffcc4' }] },
    { name: 'base-x', version: null, remark: 'Its notice stands in the source file.', texts: [{ file: 'forge-baseN.txt', url: raw('digitalbazaar/forge', 'v1.4.4', 'lib/baseN.js'), sha256: 'd71ec6da4e385e9e4a661bf5b10f302c511602a9ea535eecd043c0696f20bd41' }] },
    { name: 'DES by Paul Tero', version: null, remark: 'Its notice stands in the source file.', texts: [{ file: 'forge-des.txt', url: raw('digitalbazaar/forge', 'v1.4.4', 'lib/des.js'), sha256: '180313790550b11f74764ff88d5261a2a2cf932130109b9e35c2af8b7759fb96' }] },
    { name: 'RSA-KEM by Lautaro Cozzani', version: null, remark: 'Its notice stands in the source file.', texts: [{ file: 'forge-kem.txt', url: raw('digitalbazaar/forge', 'v1.4.4', 'lib/kem.js'), sha256: '48e941df3f3bff28810d9d7f4fce651774d5570c6537e2c01298e731d0e314b1' }] },
  ]),
  ...within('three', '0.185.1', [
    published('earcut', '3.0.2', [['earcut.txt', '324139c19d87af03fda38afea1590e00ca354c4159bdb2ae9e9cec070cfa46a8', 'LICENSE']]),
    published('gl-matrix', '3.4.3', [['gl-matrix.txt', 'f87e6877ea01390f34e32b1a618c3e5a718d0d57c4730d8195681419bcdc64d3', 'LICENSE.md']], 'One function is based on it. three does not name the version.'),
    published('paper', '0.12.17', [['paper.txt', 'f8833a38807922b4652421eb0cf29065400c55abd6f4832b9c3250dae87e1958', 'LICENSE.txt']], 'One function is a port of its getInteriorPoint. three does not name the version.'),
  ]),
  ...within('troika-three-text', '0.52.5', [
    { name: 'Typr.ts', version: null, texts: [{ file: 'typr-ts.txt', url: raw('fredli74/Typr.ts', 'master', 'LICENSE'), sha256: '44b8cdb76bb7adb8fb3ca23a63d4bbf32c2be201bae44106e712094e6cff42a7' }] },
    { name: 'woff2otf', version: null, texts: [{ file: 'woff2otf.txt', url: 'https://unpkg.com/troika-three-text@0.52.5/src/woff2otf.js', sha256: 'd9ea9d40f477e4498a79f245451797dd88ea450c3c7ac6d02c85a113ae8a01e7' }, { file: 'apache-2.0.txt', url: 'https://www.apache.org/licenses/LICENSE-2.0.txt', sha256: 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30' }] },
    { name: '@unicode-font-resolver/client', version: '1.0.2', texts: [{ file: 'unicode-font-resolver.txt', url: raw('lojjic/unicode-font-resolver', 'main', 'LICENSE'), sha256: 'fed5391ffef25b9262519659e301030945e6d82bd2ffab748e8e9c76af803602' }] },
    published('fflate', '0.8.2', [['fflate.txt', '805f6cb28bb8b6d3a0badd83c93bccd9671fa01a3b4b92b7042b0743325ac243', 'LICENSE']], 'Inside its copy of woff2otf, which does not name the version.'),
  ]),
  ...within('vfile', '6.0.3', [{ name: 'path-browserify', version: null, remark: 'Its notice stands in the source file.', texts: [{ file: 'vfile-minpath.txt', url: 'https://unpkg.com/vfile@6.0.3/lib/minpath.browser.js', sha256: 'f26f008da96444e756be6efc17708474d425369ce62e1f87504dbdefc2b72f05' }] }]),
  ...within('zod', '4.6.7', [
    { name: 'valibot', version: null, remark: 'Its Luhn check, adapted.', texts: [{ file: 'valibot.txt', url: raw('fabian-hiller/valibot', 'main', 'LICENSE.md'), sha256: '1ca6c9ca372cffe26c313464b9d9f0aef2417b27b2bad20396f4769005122d4d' }] },
    { name: 'mapOnSchema by Jaen', version: null, remark: 'Its traversal pattern, adapted from https://gist.github.com/jaens/7e15ae1984bb338c86eb5e452dee3010, which zod names as Apache-2.0.', texts: [{ file: 'apache-2.0.txt', url: 'https://www.apache.org/licenses/LICENSE-2.0.txt', sha256: 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30' }] },
  ]),
  ...within('diff3', '0.0.3', [
    { name: 'Synchrotron by Tony Garnock-Jones', version: null, texts: [{ file: 'diff3-synchrotron.txt', url: 'https://unpkg.com/diff3@0.0.3/diff3.js', sha256: 'fe03717258c4c5b24750d6f82265c3922bb47dabde538917836de91c4b6b7220' }] },
    { name: 'onp by Tatsuhiko Kubo', version: null, texts: [{ file: 'diff3-onp.txt', url: 'https://unpkg.com/diff3@0.0.3/onp.js', sha256: '83dda06289059f957da08f807643394a9e08c2853cb792e1c50c5c79b7b4f4fe' }] },
  ]),
  ...within('pako', '1.0.11', [{ name: 'zlib', version: null, remark: 'pako is a port of it.', texts: [{ file: 'pako-zlib.txt', url: 'https://unpkg.com/pako@1.0.11/lib/zlib/deflate.js', sha256: '170d7d544d380b38d5f76ab5eda29475b44ef537f4564163d6d9bece85c51c13' }] }]),
  ...within('get-intrinsic', '1.3.0', [published('lodash', '4.17.21', [['lodash.txt', 'f71e8ed126b46346494aad5486874cd8f0aafe95092ed67d2e3cb6110f939abc', 'LICENSE']], 'Its stringToPath, adapted.')]),
  ...within('isomorphic-git', '1.44.16', [published('is-git-ref-name-valid', '1.0.0', [['is-git-ref-name-valid.txt', '00cbd6581a1acf33b6b40593bab7d5c251ff5ae08404cc47abc275930cd6ec60', 'LICENSE']])]),
  ...within('yoga-layout', '3.2.1', [{ name: 'Emscripten', version: '3.1.28', remark: 'Compiled the WebAssembly and made its loader.', texts: [{ file: 'emscripten.txt', url: raw('emscripten-core/emscripten', '3.1.28', 'LICENSE'), sha256: '620a78084fc7ca97c0b5dea9abf891f3ffcadfdbf305276f099c9c4e12fc1d86' }] }]),
  ...within('@jitl/quickjs-wasmfile-release-sync', '0.32.0', [{ name: 'Emscripten', version: '5.0.1', remark: 'Compiled the WebAssembly and made its loader.', texts: [{ file: 'emscripten.txt', url: raw('emscripten-core/emscripten', '5.0.1', 'LICENSE'), sha256: '620a78084fc7ca97c0b5dea9abf891f3ffcadfdbf305276f099c9c4e12fc1d86' }] }]),
  ...within('bidi-js', '1.1.0', [{ name: 'Unicode data', version: null, remark: 'Tables made from the Unicode Character Database.', texts: [{ file: 'cldr-49.0.0.txt', url: 'https://unpkg.com/cldr-core@49.0.0/LICENSE', sha256: '65eb33419e22a297550a811b5b535f5e532f9a7e0114b516c0ea18afd53c3804' }] }]),
  ...within('get-east-asian-width', '1.7.0', [{ name: 'Unicode data', version: null, remark: 'Tables made from the Unicode Character Database.', texts: [{ file: 'cldr-49.0.0.txt', url: 'https://unpkg.com/cldr-core@49.0.0/LICENSE', sha256: '65eb33419e22a297550a811b5b535f5e532f9a7e0114b516c0ea18afd53c3804' }] }]),
  ...within('katex', '0.18.10', [{ name: 'React', version: '0.11.0', remark: 'Two string functions, adapted while React was under Apache-2.0. KaTeX does not name the version.', texts: [{ file: 'drizzle-orm.txt', url: raw('facebook/react', 'v0.11.0', 'LICENSE'), sha256: 'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4' }] }]),
  ...within('katex', '0.18.11', [{ name: 'React', version: '0.11.0', remark: 'Two string functions, adapted while React was under Apache-2.0. KaTeX does not name the version.', texts: [{ file: 'drizzle-orm.txt', url: raw('facebook/react', 'v0.11.0', 'LICENSE'), sha256: 'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4' }] }]),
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
