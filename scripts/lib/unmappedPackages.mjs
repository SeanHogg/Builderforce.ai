/**
 * The third-party packages whose bundled files have no usable source map, so nothing shows what was built into them. Someone
 * read each one, at the version named: a package or version that is not here stops the build. An entry in CONTAINED
 * (noticeContained.mjs) does not count: it names one part, not the whole package. Never generate this list from it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isOwnPackage } from './packageNotices.mjs';

/** `packages`: `<name> <version>` each. `contains`: what is in them besides their own code, and where its notices are. */
export const UNMAPPED = [
  { contains: 'Read alongside 2.0.1. This older version has no JamaJS code.', noContainedParts: true, packages: ['layout-base 1.0.2'] },
  {
    contains: 'Only their own code, as far as their files tell: none names code of others beyond an algorithm, an article or an answer it follows, and none has a folder of vendored code.',
    packages: [
      '@babel/parser 7.29.14', '@braintree/sanitize-url 7.1.2', '@hono/node-server 2.1.8', '@huggingface/blake3-jit 0.0.2',
      '@huggingface/jinja 0.5.13', '@huggingface/xetchunk-wasm 0.2.0', '@iconify/utils 3.1.8', '@isomorphic-git/idb-keyval 3.3.2',
      '@isomorphic-git/lightning-fs 4.10.5', '@monaco-editor/loader 1.7.0', '@noble/ed25519 3.0.0', '@opennextjs/cloudflare 1.20.20',
      '@react-three/rapier 2.2.0', '@swc/helpers 0.5.15', '@ungap/structured-clone 1.4.0',
      '@xyflow/react 12.12.1', 'acorn 8.18.0', 'ajv 8.20.0', 'ansi-escapes 7.3.0', 'ansi-regex 6.6.0', 'async-lock 1.5.0', 'auto-bind 5.0.1', 'available-typed-arrays 1.0.7', 'bail 2.0.2', 'base64-js 1.5.1',
      'buffer 6.0.3', 'call-bind 1.0.9', 'call-bind-apply-helpers 1.0.2', 'call-bound 1.0.4', 'camera-controls 3.1.2', 'ccount 2.0.1',
      'classcat 5.0.5', 'clean-git-ref 2.0.1', 'cli-boxes 4.0.1', 'cli-cursor 4.0.0', 'cli-truncate 6.2.0', 'code-excerpt 4.0.0',
      'comma-separated-tokens 2.0.3', 'content-type 1.0.5', 'convert-to-spaces 2.0.1', 'cose-base 1.0.3', 'cose-base 2.2.0', 'crc-32 1.2.2',
      'cytoscape-cose-bilkent 4.1.0', 'cytoscape-fcose 2.2.0', 'd3-axis 3.0.1', 'd3-color 3.1.0', 'd3-color 3.1.1', 'd3-dispatch 3.0.1',
      'd3-dispatch 3.0.2', 'd3-drag 3.0.0', 'd3-drag 3.0.1', 'd3-ease 3.0.1', 'd3-ease 3.0.2', 'd3-format 3.1.3', 'd3-hierarchy 3.1.3',
      'd3-interpolate 3.0.1', 'd3-interpolate 3.0.2', 'd3-path 3.1.1', 'd3-sankey 0.12.3', 'd3-scale 4.0.3', 'd3-scale-chromatic 3.1.1',
      'd3-selection 3.0.0', 'd3-selection 3.0.1', 'd3-shape 3.2.1', 'd3-time 3.1.1', 'd3-time-format 4.1.1', 'd3-timer 3.0.1',
      'd3-timer 3.0.2', 'd3-transition 3.0.1', 'd3-transition 3.0.2', 'd3-zoom 3.0.0', 'd3-zoom 3.0.1', 'dayjs 1.11.23',
      'decode-named-character-reference 1.3.0', 'define-data-property 1.1.4', 'devlop 1.1.0', 'dunder-proto 1.0.1', 'environment 1.1.0',
      'es-define-property 1.0.1', 'es-errors 1.3.0', 'es-object-atoms 1.1.2', 'escape-string-regexp 2.0.0', 'escape-string-regexp 4.0.0',
      'escape-string-regexp 5.0.0', 'estree-util-is-identifier-name 3.0.0', 'extend 3.0.2', 'fake-indexeddb 6.2.5', 'fast-deep-equal 3.1.3',
      'fast-uri 3.1.9', 'fastdom 1.0.12', 'fflate 0.8.3', 'fflate 0.8.4', 'for-each 0.3.5', 'function-bind 1.1.2', 'gearhash-jit 1.0.2',
      'get-proto 1.0.1', 'gopd 1.2.0', 'has-property-descriptors 1.0.2', 'has-symbols 1.1.0', 'has-tostringtag 1.0.2', 'hasown 2.0.4',
      'hast-util-from-dom 5.0.1', 'hast-util-from-html-isomorphic 2.0.0', 'hast-util-parse-selector 4.0.0', 'hast-util-to-jsx-runtime 2.3.6',
      'hast-util-to-jsx-runtime 2.3.7', 'hast-util-to-text 4.0.3', 'hast-util-whitespace 3.0.0', 'hastscript 9.0.3',
      'html-url-attributes 3.0.1', 'ieee754 1.2.1', 'ignore 7.0.17', 'indent-string 5.0.0', 'inherits 2.0.4', 'is-callable 1.2.7',
      'is-fullwidth-code-point 5.1.0', 'is-in-ci 2.0.0', 'is-plain-obj 4.1.0', 'is-typed-array 1.1.15', 'isarray 2.0.5',
      'isomorphic-textencoder 1.0.1', 'js-yaml 4.3.2', 'json-schema-traverse 1.0.0', 'jsonc-parser 3.3.1', 'just-debounce-it 3.2.0',
      'just-once 2.2.0', 'lib0 0.2.119', 'lib0 0.2.120', 'lines-and-columns 1.2.4', 'loglevel 1.9.2',
      'longest-streak 3.1.0', 'markdown-table 3.0.4', 'math-intrinsics 1.1.0', 'mdast-util-find-and-replace 3.0.3',
      'mdast-util-from-markdown 2.1.0', 'mdast-util-gfm 3.1.0', 'mdast-util-gfm-autolink-literal 2.0.1', 'mdast-util-gfm-footnote 2.1.0',
      'mdast-util-gfm-strikethrough 2.0.1', 'mdast-util-gfm-table 2.0.0', 'mdast-util-gfm-task-list-item 2.0.0', 'mdast-util-math 3.0.0',
      'mdast-util-phrasing 4.1.0', 'mdast-util-to-hast 13.2.1', 'mdast-util-to-markdown 2.2.0', 'mdast-util-to-markdown 2.2.3',
      'mdast-util-to-string 4.0.0', 'micromark 4.0.3', 'micromark-core-commonmark 2.0.4', 'micromark-extension-gfm 3.0.0',
      'micromark-extension-gfm-autolink-literal 2.1.0', 'micromark-extension-gfm-footnote 2.1.0',
      'micromark-extension-gfm-strikethrough 2.1.0', 'micromark-extension-gfm-table 2.1.2', 'micromark-extension-gfm-task-list-item 2.1.0',
      'micromark-extension-math 3.1.0', 'micromark-factory-destination 2.0.1', 'micromark-factory-label 2.0.1',
      'micromark-factory-space 2.1.0', 'micromark-factory-title 2.0.1', 'micromark-factory-whitespace 2.0.1',
      'micromark-util-character 2.1.1', 'micromark-util-chunked 2.0.1', 'micromark-util-classify-character 2.0.1',
      'micromark-util-combine-extensions 2.0.1', 'micromark-util-decode-numeric-character-reference 2.0.2',
      'micromark-util-decode-string 2.0.1', 'micromark-util-edit-map 1.0.0', 'micromark-util-html-tag-name 2.0.1',
      'micromark-util-normalize-identifier 2.0.1', 'micromark-util-resolve-all 2.0.1', 'micromark-util-sanitize-uri 2.0.1',
      'micromark-util-subtokenize 2.1.0', 'mimic-fn 2.1.0', 'mp4-muxer 5.2.2', 'next-intl 4.15.1', 'onetime 5.1.2', 'pify 4.0.1',
      'possible-typed-array-names 1.1.0', 'property-information 7.2.0', 'quickjs-emscripten-core 0.32.0', 'react 19.3.1', 'react-dom 19.3.1',
      'react-markdown 10.1.0', 'react-reconciler 0.33.0', 'rehype-katex 7.0.1', 'remark-gfm 4.0.1', 'remark-math 6.0.0',
      'remark-parse 11.0.0', 'remark-rehype 11.1.2', 'restore-cursor 4.0.0', 'safe-buffer 5.2.1', 'scheduler 0.27.0', 'scheduler 0.28.0',
      'set-function-length 1.2.2', 'signal-exit 3.0.7', 'slice-ansi 10.0.0', 'slice-ansi 9.0.0', 'smol-toml 1.9.1',
      'space-separated-tokens 2.0.2', 'stack-utils 2.0.6', 'state-local 1.0.7', 'string-width 8.3.0', 'strip-ansi 7.2.0', 'stylis 4.4.0',
      'sucrase 3.35.1', 'suspend-react 0.1.3', 'terminal-size 4.0.1', 'to-buffer 1.2.2', 'trim-lines 3.0.1', 'troika-three-utils 0.52.5',
      'troika-worker-utils 0.52.0', 'trough 2.2.0', 'ts-interface-checker 0.1.13', 'tslib 1.14.1', 'tslib 2.8.1', 'tslib 2.9.1', 'typed-array-buffer 1.0.3',
      'unified 11.0.5', 'unist-util-is 6.0.1', 'unist-util-position 5.0.0', 'unist-util-stringify-position 4.0.0', 'unist-util-visit 5.1.0',
      'unist-util-visit 5.2.0', 'unist-util-visit-parents 6.0.2', 'unist-util-visit-parents 6.1.0', 'use-intl 4.14.9', 'use-intl 4.15.1',
      'use-sync-external-store 1.7.0', 'vfile-message 4.0.3', 'vfile-message 4.0.4', 'web-namespaces 2.0.1',
      'webgl-sdf-generator 1.1.1', 'webm-muxer 5.1.4', 'which-typed-array 1.1.24', 'widest-line 6.0.0', 'wrap-ansi 10.0.0', 'y-monaco 0.1.6',
      'y-protocols 1.0.7', 'y-websocket 2.1.0', 'yaml 2.9.1', 'zod-to-json-schema 3.25.2', 'zustand 4.5.7', 'zustand 5.0.16',
    ],
  },
  {
    contains: 'Code of others that their own licence file or their notices file names, which the notices take over: lodash (es-toolkit), Underscore (lodash-es), dagre and graphlib (dagre-d3-es), Paul Johnston (sha.js), Christopher Jeffrey and others (monaco-editor).',
    packages: [
      'dagre-d3-es 7.0.14', 'es-toolkit 1.54.0', 'lodash-es 4.18.1', 'monaco-editor 0.55.1', 'sha.js 2.4.12',
    ],
  },
  { contains: "Next's own code. What lies in dist/compiled is read folder by folder (nestedNotices.mjs).", packages: ['next 15.5.29'] },
  { contains: 'The inference engine as WebAssembly. Its ThirdPartyNotices are in SUPPLIED.', packages: ['onnxruntime-web 1.22.0-dev.20250409-89f8206ba4'] },
  { contains: "TVM's runtime, the helpers of tslib (0BSD) and a loader made by Emscripten, whose version is written nowhere in it.", packages: ['@mlc-ai/web-runtime 0.28.0-dev2'] },
  { contains: 'A lexer in C, compiled to WebAssembly without a runtime. The JavaScript fallback that is ported from Acorn (lexer.js) is not bundled.', packages: ['es-module-lexer 1.7.0'] },
  { contains: "Only one helper of Babel's own is bundled (extends.js), not the one from regenerator.", packages: ['@babel/runtime 7.29.10'] },
  { contains: 'Only the WebSocket helper is bundled, not the CSS one with code by Cristian Bote.', packages: ['hono 4.13.28'] },
  { contains: 'Fonts, under the licence file of each.', packages: ['@fontsource/inter 5.3.0', '@fontsource/jetbrains-mono 5.3.0'] },
  // Code of others found inside; the texts are in CONTAINED.
  { contains: "Go's runtime and library. Read: the package and the headers of its browser Go runtime.", packages: ['esbuild-wasm 0.24.2'] },
  { contains: "Two modules generated from Unicode's data. Read: four source maps of each version.", packages: ['@formatjs/icu-messageformat-parser 3.5.16', '@formatjs/icu-messageformat-parser 3.5.23'] },
  { contains: 'Other packages, among them lodash-es 4.17.23 and 4.18.1, both in each version. Read: the 96 source maps of each version and licence headers.', packages: ['@mermaid-js/parser 1.2.0', '@mermaid-js/parser 1.2.1'] },
  { contains: 'js-yaml, besides the dependencies its source maps name, which are tracked from those maps. Read: the 276 source maps of each version and the credits in its bundles.', packages: ['mermaid 11.16.1', 'mermaid 11.17.2'] },
  { contains: "pdfjs-dist. Read: the published dist, the package's build command and pdfjs.rolldown.config.ts of unjs/unpdf at v1.9.1.", packages: ['unpdf 1.9.1'] },
  { contains: 'index.js refers to color-convert for its colour conversions.', packages: ['ansi-styles 6.2.3', 'ansi-styles 7.0.0'] },
  { contains: 'dist/methods/mix.js refers to dart-sass.', packages: ['khroma 2.1.0'] },
  { contains: 'src/core/Grid.tsx of its repository credits THREE.InfiniteGridHelper and threlte.', packages: ['@react-three/drei 10.7.9'] },
  { contains: "The browser SHA-1 (from Chris Veness) and MD5 (from JavaScript-MD5, after Paul Johnston's), by the headers of those two files in its repository.", packages: ['uuid 11.1.1'] },
  // Read in the earlier pass that filled CONTAINED's "Found by reading the packages without a source map". What was found
  // is recorded; which of their other files were opened is not.
  { contains: 'Vendored hash-wasm and lz4js, and a WebAssembly loader made by Emscripten.', packages: ['@huggingface/hub 2.17.11'] },
  { contains: 'react-reconciler.', packages: ['@react-three/fiber 9.8.2'] },
  { contains: "d3-ease's cubic easing.", packages: ['@xyflow/system 0.0.84'] },
  { contains: "Code forked from Fabrice Bellard's terminal for jslinux.", packages: ['@xterm/xterm 5.5.0'] },
  { contains: 'quickselect.', packages: ['d3-array 3.2.5'] },
  { contains: 'fmin.', packages: ['@upsetjs/venn.js 2.0.0'] },
  { contains: 'hachure-fill, path-data-parser, points-on-curve and points-on-path.', packages: ['roughjs 4.6.6'] },
  { contains: 'lodash, heap, Thenable, bezier-easing, a spring function of Framer.js and gl-matrix.', packages: ['cytoscape 3.35.1'] },
  { contains: "JamaJS' singular value decomposition.", packages: ['layout-base 2.0.1'] },
  { contains: 'jsbn, jsjws and RSAES-OAEP.js, base-x, DES and RSA-KEM, by the notices in those source files.', packages: ['node-forge 1.4.4'] },
  { contains: 'earcut, gl-matrix, paper, Geometric Tools, ltc_code, Filament and glTF-Sample-Viewer. What it takes from Ericson is in UNDECIDED.', packages: ['three 0.185.1'] },
  { contains: 'Typr.ts, woff2otf with fflate, and @unicode-font-resolver/client.', packages: ['troika-three-text 0.52.5'] },
  { contains: 'path-browserify, by the notice in lib/minpath.browser.js.', packages: ['vfile 6.0.3'] },
  { contains: "valibot's Luhn check and Jaen's mapOnSchema.", packages: ['zod 4.6.7'] },
  { contains: 'Synchrotron (diff3.js) and onp (onp.js).', packages: ['diff3 0.0.3'] },
  { contains: 'A port of zlib.', packages: ['pako 1.0.11'] },
  { contains: "lodash's stringToPath.", packages: ['get-intrinsic 1.3.0'] },
  { contains: 'is-git-ref-name-valid.', packages: ['isomorphic-git 1.44.16'] },
  { contains: 'WebAssembly and its loader, made by Emscripten.', packages: ['yoga-layout 3.2.1', '@jitl/quickjs-wasmfile-release-sync 0.32.0'] },
  { contains: 'Tables made from the Unicode Character Database.', packages: ['bidi-js 1.1.0', 'get-east-asian-width 1.7.0'] },
  { contains: 'Two string functions of React 0.11.0.', packages: ['katex 0.18.10', 'katex 0.18.11'] },
];

/**
 * Parts under a licence that is not in ACCEPTED, or that names none. Nobody accepted them; the build names them until
 * someone decides, and then the entry goes: into CONTAINED with its text, or out with the package.
 */
export const UNDECIDED = [
  { package: 'three 0.185.1', part: 'Triangle.closestPointToPoint and Line3.distanceSqToLine3, and OBB.clampPoint, OBB.intersectsOBB and OBB.intersectsPlane in examples/jsm/math/OBB.js, from Real-Time Collision Detection by Christer Ericson; Triangle says "algorithm thanks to Real-Time Collision Detection by Christer Ericson, published by Morgan Kaufmann Publishers, (c) 2005 Elsevier Inc., under the accompanying license", which three does not include' },
];

const SHOWN = 4;

const packageAt = (dir) => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));

/** The UNDECIDED parts of the bundled packages, one line each. */
export function undecidedParts(unmappedFiles, undecided = UNDECIDED) {
  const bundled = [...unmappedFiles.keys()].map(packageAt).map(({ name, version }) => `${name} ${version}`);
  return undecided.filter((entry) => bundled.includes(entry.package)).map((entry) => `${entry.package}: ${entry.part}`);
}

/** @param {Map<string, string[]>} unmappedFiles  From `bundleContents`. */
export function unmappedProblems(unmappedFiles, unread = UNMAPPED) {
  const known = unread.flatMap(({ packages }) => packages);
  return [...unmappedFiles].flatMap(([dir, files]) => {
    const { name, version } = packageAt(dir);
    if (isOwnPackage(name) || known.includes(`${name} ${version}`)) return [];
    const others = known.filter((entry) => entry.startsWith(`${name} `)).map((entry) => entry.slice(name.length + 1));
    const listed = `${files.slice(0, SHOWN).join(', ')}${files.length > SHOWN ? ` and ${files.length - SHOWN} more` : ''}`;
    return [`${name} ${version} has bundled files without a usable source map (${listed}): read whether they carry code of others, then add it to UNMAPPED in scripts/lib/unmappedPackages.mjs${others.length > 0 ? `, which was read for ${[...new Set(others)].join(' and ')}` : ''}`];
  });
}
