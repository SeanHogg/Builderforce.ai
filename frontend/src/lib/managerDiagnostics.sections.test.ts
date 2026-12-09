import { describe, expect, it } from 'vitest';
import { REPORT_BUDGET_CHARS } from '@builderforce/diagnostics-report';
import * as index from './managerDiagnostics';
import {
  buildManagerDiagnosticsReport,
  managerDiagnosticsSections,
  managerFindings,
  type ManagerDiagnosticsInput,
} from './managerDiagnostics';
import type { ManagerOverview } from './builderforceApi';

/**
 * `managerDiagnostics.ts` is an index over `managerDiagnostics/`: the split must change
 * nothing a reader of the report, or an importer of this path, can see.
 */
const NOW = '2026-12-09T00:00:00.000Z';
const policy = {
  enabled: true, managerRef: 'manager-1', managerKind: 'agent', managerType: 'ai',
  autoBusinessValue: true, autoPrioritize: true, autoAssign: true, autoSchedule: true,
  requireSignoffToComplete: false, allowAutoMerge: true, allowAutoStaffLanes: true,
};
const overview = {
  managed: true,
  policy, config: null, tenantPolicy: policy, tenantConfig: undefined,
  stats: {
    total: 10, unscored: 0, unranked: 0, undated: 0, unowned: 0, flagged: 0, openPullRequests: 0,
    lastRunAt: NOW,
  },
  autonomy: { tokenBlocked: false, reason: null, effectivePlan: 'pro' },
  runTasks: [], actions: [], directives: [], backlog: [], passes: [],
} as unknown as ManagerOverview;
const input: ManagerDiagnosticsInput = { projectId: 3, overview, stalls: null, stallsError: 'offline' };
const ctx = { capturedAt: NOW, uiVersion: '2026.12.1' };

const HEADINGS: ReadonlyArray<[string, string]> = [
  ['findings', '-- Findings ('],
  ['manager', '-- Manager --'],
  ['policy', '-- Effective policy (built-in default ← workspace ← this project) --'],
  ['limits', '-- Operating limits (as the passes themselves reported) --'],
  ['sign-off', '-- Sign-off gate --'],
  ['autonomy', '-- Autonomy health (tenant-wide) --'],
  ['throughput', '-- Today (throughput: what actually got done) --'],
  ['backlog', '-- Backlog health (open, non-archived, non-system tickets) --'],
  ['staffing', '-- Board staffing (why managed tickets can or cannot dispatch) --'],
  ['passes', '-- Management passes (0 most recent) --'],
  ['census', '-- Stall census (EVERY ticket) + platform findings --'],
  ['stuck-register', '-- Stuck register (the per-ticket sample deep triage has worked) --'],
  ['decision-feed', '-- Decision feed (0 most recent) --'],
  ['directives', '-- Standing coaching directives (0 active of 0) --'],
];

describe('manager report split into managerDiagnostics/', () => {
  // regression: the report keeps its sections in the same order and under the same headings after the split
  it('regression: the sections come in the same order, each opening with its heading', () => {
    const sections = managerDiagnosticsSections(input, ctx);
    expect(sections.map((s) => s.id)).toEqual(HEADINGS.map(([id]) => id));
    for (const [i, [, heading]] of HEADINGS.entries()) {
      expect(sections[i]!.lines[0]!.startsWith(heading)).toBe(true);
    }
  });

  // regression: the manager report still ends with its JSON appendix inside the budget
  it('regression: the report still ends with its JSON appendix, inside the budget', () => {
    const text = buildManagerDiagnosticsReport(input, ctx);
    expect(text.startsWith('=== BUILDERFORCE AI MANAGER DIAGNOSTICS ===\n\n-- Environment --')).toBe(true);
    expect(text).toContain('projectId: 3');
    const at = text.indexOf('-- Raw payload (JSON) --');
    expect(at).toBeGreaterThan(text.indexOf('-- Standing coaching directives'));
    expect(JSON.parse(text.slice(text.indexOf('{', at)))).toMatchObject({ projectId: 3 });
    expect(text.length).toBeLessThan(REPORT_BUDGET_CHARS);
  });

  it('names an unloaded register in the findings instead of reading it as "nothing is stuck"', () => {
    const codes = managerFindings(input, Date.parse(NOW)).map((f) => f.code);
    expect(codes).toContain('stall_register_unavailable');
  });

  it('keeps every public name importable from the original path', () => {
    for (const name of [
      'ACTION_WINDOW_HEAD', 'ACTION_WINDOW_TAIL', 'CONCENTRATED_COHORT_SHARE', 'MANAGER_CRON_PERIOD_MS',
      'MAX_CAUSE_WORDINGS', 'NEVER_ATTEMPTED_AFTER_MS', 'REPEAT_FINDING_THRESHOLD', 'STALE_LAST_RUN_MS',
      'STALE_RUN_TASK_MS', 'STALL_WINDOW_HEAD', 'STALL_WINDOW_TAIL', 'buildManagerDiagnosticsReport',
      'classifyPass', 'describeStaffingVerdict', 'managerDiagnosticsSections', 'managerFindings',
      'parseActionDetail', 'passCountersFrom', 'passesByRunTask', 'repeatedActions', 'stateAwareFeed',
      'summarizeBoardStaffing', 'summarizePassLimits', 'summarizeSignoffs',
    ]) {
      expect(index, name).toHaveProperty(name);
    }
  });
});
