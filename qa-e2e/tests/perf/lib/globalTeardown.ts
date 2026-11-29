/**
 * Merges the areas the specs wrote into `perf-results/<run id>.json` and prints the table.
 * A failed target is reported, never thrown: the numbers are machine-specific, so a miss
 * is information for the person reading the table, not a CI verdict.
 */
import { currentRunId, failedTargets, formatTable, readParts, writeReport } from './report';

export default async function globalTeardown(): Promise<void> {
  const runId = currentRunId();
  const areas = readParts(runId);
  if (areas.length === 0) {
    console.log('[perf] no area results were written (no perf spec ran).');
    return;
  }
  const report = { runId, generatedAt: new Date().toISOString(), areas };
  const file = writeReport(report);
  console.log(`\n${formatTable(report)}\n`);
  const failed = failedTargets(report);
  if (failed.length > 0) console.log(`[perf] targets missed on this machine: ${failed.join(', ')}`);
  console.log(`[perf] results: ${file}`);
}
