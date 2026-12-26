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
];
