import { registerRules } from '../registry.mjs';

/** Only trusted CI manifests can supply executable guard commands. */
export function registerGuards(manifest) {
  return registerRules(manifest.map(([id, file, ...args]) => ({ id, scope: 'repo', file, args })));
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
