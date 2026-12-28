import { registerRules } from '../registry.mjs';

// These checks require capabilities outside the read-only source snapshot.
const hostRequirements = new Map([
  ['check:source-package-graph', 'linked builds'],
  ['check:pinned-deps', 'installed dependencies'],
  ['check:single-workspace', 'Git index'],
  ['check:bfi-web-vendored', 'vendored artifacts'],
  ['check:bfi-node-vendored', 'vendored artifacts'],
  ['check:license-files', 'Git index and file digests'],
  ['check:code-signals', 'Git history'],
  ['check:code-size', 'Git history'],
  ['check:tests-unchanged', 'Git history'],
  ['check:burnrate-parity', 'BurnRateOS checkout'],
  ['audit:burnrate-cutover', 'audit CLI'],
  ['audit:burnrate-tenancy', 'audit CLI'],
  ['check:blog-index', 'generated index'],
  ['check:compare-vendor-facts', 'review clock'],
  ['check:webllm-catalog', 'installed WebLLM catalog'],
  ['check:react-hooks', 'ESLint and Git'],
]);

/** Only trusted CI manifests can supply executable guard commands. */
export function registerGuards(manifest, fileRules = []) {
  const snapshots = new Map(fileRules.map(rule => [rule.id, rule]));
  return registerRules(manifest.map(([id, file, ...args]) => {
    const row = { id, scope: 'repo', file, args };
    if (snapshots.has(id)) return { ...row, snapshotRule: snapshots.get(id) };
    if (hostRequirements.has(id)) return { ...row, requires: hostRequirements.get(id) };
    return row;
  }));
}

export function guardReport(results) {
  const failed = results.filter(r => r.code !== 0);
  const bar = '='.repeat(70);
  const diagnostics = failed.map(r => ({
    analyzer: 'guard', ruleId: r.name, severity: 'error', file: '', line: 0,
    message: r.output.trim(), snippet: '',
  }));
  const findings = failed.flatMap((r, i) => r.violations?.length ? r.violations : [diagnostics[i]]);
  const report = diagnostics.map(f => '\n' + bar + '\n✗ ' + f.ruleId + '\n' + bar + '\n' + f.message + '\n').join('');
  return { failed, findings, report };
}
