import { published } from './noticeChoices.mjs';

/** `util.parseArgs` in the core package (src/node/utilParseArgs.ts), which the process worker bundles. */
const NODE_PARSE_ARGS = {
  name: 'Node.js', version: null, remark: 'util.parseArgs, ported from Node 20 (lib/internal/util/parse_args). The text is the part of the file for Node.js itself.',
  texts: [{ file: 'nodejs.txt', url: 'https://github.com/nodejs/node/blob/v20.19.0/LICENSE', sha256: 'fbc04dcc36cecba7c042277274bbbd510ec34c496bd1ebbaf8d5febd1f403ac3' }],
};

/**
 * What is third-party inside our own published packages that carry no THIRD_PARTY_NOTICES yet, as data (`ownPackages.mjs`
 * applies it). One of two answers:
 * `nothing`: why nothing third-party is inside. Without a `version` the package's source maps have to show it on every build;
 *   with one, someone read that version.
 * `inside`: what that `version` contains, each with its texts: ours (`noticeTexts/`, by sha256) or `files` the package ships.
 *
 * @type {Array<{ name: string, version?: string, nothing?: string, inside?: Array<object> }>}
 */
export const OWN_CONTENTS = [
  ...['builderforce-memory', 'builderforce-memory-engine', 'builderforce-memory-mcp', 'builderforce-local-inference', 'builderforce-sdk']
    .map((name) => ({ name: `@seanhogg/${name}`, nothing: 'Compiled file by file: its dependencies stay imports, and each file has a source map.' })),
  // rrweb is only in its replay files (player.js, recorder.js): they have no source map, so bundling one stops the build.
  { name: '@seanhogg/builderforce-insights', nothing: 'Its modules hold our own source, and each has a source map.' },
  {
    name: '@seanhogg/builderforce-mcp', version: '0.1.1',
    nothing: 'Its bundles have no source map. Every package they use is still an import (@modelcontextprotocol/sdk, jsonc-parser, smol-toml).',
  },
  {
    // Compiled file by file, with source maps: read for ported code.
    name: '@seanhogg/builderforce-webcontainers-core', version: '2026.11.73', inside: [NODE_PARSE_ARGS],
  },
  {
    // Read from the metafiles of its two build scripts (`build-sw.mjs`, `build-launcher.mjs`) at the released commit.
    name: '@seanhogg/builderforce-webcontainers', version: '2026.11.73',
    inside: [
      NODE_PARSE_ARGS,
      ...[['@jridgewell/gen-mapping', '0.3.13'], ['@jridgewell/sourcemap-codec', '1.6.0'], ['@jridgewell/trace-mapping', '0.3.31']]
        .map(([name, version]) => part(name, version, 'jridgewell-sourcemaps.txt', '769d154fbde32a915af110b1123650bc79f4cbe675acc66e005265bf069c6c6c')),
      part('@jridgewell/resolve-uri', '3.1.2', 'jridgewell-resolve-uri.txt', 'b8778b155bfde5a28b023a558753c0fa058a52bb9de35c343c250be1bbcdedab'),
      part('acorn', '8.18.0', 'acorn.txt', '76a876cf886ff9be2a8b5e2e86514fed06223c8c9f0c1e9ee9606e93841e00b7'),
      {
        name: 'drizzle-orm', version: '0.45.4',
        texts: [{ file: 'drizzle-orm.txt', url: 'https://github.com/drizzle-team/drizzle-orm/blob/0.45.4/LICENSE', sha256: 'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4' }],
      },
      part('es-module-lexer', '1.7.0', 'es-module-lexer.txt', '8a4b6c44eebfb026d23719a348145a661a555568dbfdc11618ff2d0dd9306b00'),
      part('esbuild-wasm', '0.24.2', 'esbuild.txt', 'b40ec5baec7bb34fa5b1c09521fa3cd52d5fad7adafed74932a2010d3612a681', 'LICENSE.md'),
      part('fflate', '0.8.3', 'fflate.txt', '0a1df3a083d0c010560aa342e87959c8c1070e6fd54545741f083f22d0c8b551'),
      part('lines-and-columns', '1.2.4', 'lines-and-columns.txt', '456fe85ad3e71db9523313cf7437b0f90c392d8a48c869908e46716b26d2cf53'),
      part('smol-toml', '1.9.1', 'smol-toml.txt', 'fa5659948374d4f555594f47f6da073b40dc503e921aeeece30df4362b3051a5'),
      part('sucrase', '3.35.1', 'sucrase.txt', 'c43b99fc682391ced47fee2bf964bc387ab5e65ba7b626b39cd6d1facd24e6a5'),
      part('ts-interface-checker', '0.1.13', 'ts-interface-checker.txt', 'b40930bbcf80744c86c46a12bc9da056641d722716c378f5659b9e555ef833e1'),
      part('workers-qb', '1.16.0', 'workers-qb.txt', 'd42bcaed82ed0038e35c4fb05ff2b0d94b0f0b194cc0a530d05bd8707fe7cb1e'),
      part('yaml', '2.9.1', 'yaml.txt', '5bba27375d93e9119f76c1015f7672cf9ad5f70952296e0842fb2243d6376869'),
      {
        // The Valkey host in the process worker. Its valkey.wasm is fetched at run time; the package ships its licence too.
        name: 'vado', version: null, url: 'https://github.com/vaishnav-mk/vado',
        files: ['LICENSE-vado', 'NOTICE-vado', 'LICENSE-valkey'].map((file) => `src/database/valkey/vendor/${file}`),
      },
    ],
  },
];

/** A contained package with one licence file. */
function part(name, version, file, sha256, path = 'LICENSE') {
  return published(name, version, [[file, sha256, path]]);
}
