/** The ONE place the bundled analyzers' versions are pinned (a tiny module, so a test can read the real values cheaply). */
export const TYPESCRIPT_PIN = 'typescript@6.0.2';
export const ANALYZER_VERSIONS = {
  'dependency-cruiser': '16.10.4',
  jscpd: '4.0.5',
  knip: '6.52.0',
} as const;
