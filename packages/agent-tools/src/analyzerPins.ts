/** The ONE place the bundled analyzers' versions are pinned (a tiny module, so a test can read the real values cheaply). */
export const TYPESCRIPT_PIN = 'typescript@6.0.2';

/** The oxc packages the import graph (`@builderforce/code/importGraph/node`) parses and resolves with; the VSIX ships them. */
export const OXC_PINS = {
  'oxc-parser': '0.161.0',
  'oxc-resolver': '11.24.2',
} as const;

/**
 * The in-house import graph's version: its algorithm (`1.0.0`, bumped when the report changes) and the oxc parser it ran
 * on, so a measurement taken with another parser is never compared with this one as if equal.
 */
export const IMPORT_GRAPH_VERSION = `1.0.0+oxc-${OXC_PINS['oxc-parser']}`;

export const ANALYZER_VERSIONS = {
  'import-graph': IMPORT_GRAPH_VERSION,
  jscpd: '4.0.5',
  knip: '6.52.0',
} as const;

/** The npm packages the VSIX's `analyzers/package.json` installs: the npm analyzers, the oxc packages and TypeScript. */
export const BUNDLED_NPM_PINS: Readonly<Record<string, string>> = {
  jscpd: ANALYZER_VERSIONS.jscpd,
  knip: ANALYZER_VERSIONS.knip,
  ...OXC_PINS,
  typescript: TYPESCRIPT_PIN.slice(TYPESCRIPT_PIN.lastIndexOf('@') + 1),
};
