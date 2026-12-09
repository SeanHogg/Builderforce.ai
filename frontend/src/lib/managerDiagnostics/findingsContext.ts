/**
 * What every group of manager findings reads and writes: the report input, the capture
 * instant, the recorded passes, and the three severity buckets they push into.
 */
import type { ManagerPassRecord, ManagerPolicy } from '../builderforceApi';
import type { ManagerDiagnosticsInput, ManagerFinding } from './model';
import { passesByRunTask } from './model';
import { workspaceTierValue } from './format';

export interface FindingsBuckets {
  critical: ManagerFinding[];
  warning: ManagerFinding[];
  info: ManagerFinding[];
}

export interface FindingsContext {
  input: ManagerDiagnosticsInput;
  nowMs: number | null;
  /** Pass counters come from the server's RECORDED summary (migration 1082), keyed by the
   *  run card each pass closed — never from re-parsing that card's English description. */
  passRecords: ReadonlyMap<number, ManagerPassRecord>;
  /** The workspace tier's stored opinion on one policy key. */
  workspaceTier: (key: keyof ManagerPolicy) => unknown;
  out: FindingsBuckets;
}

export function createFindingsContext(input: ManagerDiagnosticsInput, nowMs: number | null): FindingsContext {
  const { overview } = input;
  return {
    input,
    nowMs,
    passRecords: passesByRunTask(overview.passes),
    workspaceTier: (key) => workspaceTierValue(overview.tenantConfig, overview.tenantPolicy, key),
    out: { critical: [], warning: [], info: [] },
  };
}
