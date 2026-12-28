import { writeFileSync } from 'node:fs';
import { readBaseline } from './ratchet.mjs';
import { compareBaseline, findingKey } from '../registry.mjs';

export { runGuards } from './runGuards.mjs';
export { runtimePerformanceRules, runtimeFindings, scanRuntimePerformance } from './runtimePerformance.mjs';
export { runFileRules } from './fileRules.mjs';
export { collectSourceFiles } from './collectSourceFiles.mjs';
export { loadParser } from './oxcParse.mjs';
export { SKIP_DIRS } from './skipDirs.mjs';
export { readBaseline, reportRatchet } from './ratchet.mjs';
export { renderSummary } from './scanCodebaseSummary.mjs';

export { registerGuards, guardReport } from './guardReport.mjs';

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
