import { writeFileSync } from 'node:fs';
import { readBaseline } from './ratchet.mjs';
import { compareBaseline, findingKey, registerRules } from '../registry.mjs';

export { collectSourceFiles } from './collectSourceFiles.mjs';
export { loadParser } from './oxcParse.mjs';
export { SKIP_DIRS } from './skipDirs.mjs';
export { readBaseline, reportRatchet } from './ratchet.mjs';
export { renderSummary } from './scanCodebaseSummary.mjs';

/** Only trusted CI manifests can supply executable guard commands. */
export function registerGuards(manifest) {
  return registerRules(manifest.map(([id, file, ...args]) => ({ id, scope: 'repo', file, args })));
}

export function guardReport(results) {
  const failed = results.filter(r => r.code !== 0);
  const bar = '='.repeat(70);
  const findings = failed.map(r => ({
    analyzer: 'guard', ruleId: r.name, severity: 'error', file: '', line: 0,
    message: r.output.trim(), snippet: '',
  }));
  const report = findings.map(f => '\n' + bar + '\n✗ ' + f.ruleId + '\n' + bar + '\n' + f.message + '\n').join('');
  return { failed, findings, report };
}

/** --baseline is opt-in. Only an explicit update after a completed run can replace it. */
export function scanExit({ analyzerStatus, findings }, { baseline, update }) {
  if (analyzerStatus.some(a => a.status !== 'ok')) return 1;
  if (!baseline) return 0;
  const keys = [...new Set(findings.map(findingKey))].sort();
  if (update) {
    writeFileSync(baseline, keys.map(k => k + '\n').join(''));
    return 0;
  }
  const { added, stale } = compareBaseline(keys, readBaseline(baseline));
  console.log('Scan baseline: ' + added.length + ' new, ' + stale.length + ' resolved');
  for (const key of added) console.log(key);
  return added.length ? 1 : 0;
}
