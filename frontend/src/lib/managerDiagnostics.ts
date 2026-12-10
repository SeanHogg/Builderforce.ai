/**
 * managerDiagnostics — turn the AI Manager surface into ONE pasteable report.
 *
 * This is the public index; the implementation lives in `./managerDiagnostics/`, split by
 * responsibility:
 *
 *   • `model`            — the input, the finding shape, constants, pass counters/outcome;
 *   • `format`           — small pure formatters (ages, shares, tri-state tier values);
 *   • `summaries`        — sign-off rollup, pass limits, board-staffing verdict, repeats;
 *   • `findingTables` / `findings*` — the ranked findings, one module per group;
 *   • `renderState` / `renderFeeds` — the section body renderers;
 *   • `report`           — the section provider and the one-builder call with its appendix.
 *
 * Answer first (the findings), evidence second, the raw JSON last. PURE — no clock, no
 * fetch, no DOM, no i18n; the body is English (except sections whose labels the caller
 * supplies) while the button around it is localized.
 */
export {
  ACTION_WINDOW_HEAD,
  ACTION_WINDOW_TAIL,
  MANAGER_CRON_PERIOD_MS,
  MAX_CAUSE_WORDINGS,
  REPEAT_FINDING_THRESHOLD,
  STALE_LAST_RUN_MS,
  STALE_RUN_TASK_MS,
  STALL_WINDOW_HEAD,
  STALL_WINDOW_TAIL,
  classifyPass,
  passCountersFrom,
  passesByRunTask,
  type FindingSeverity,
  type ManagerDiagnosticsInput,
  type ManagerFinding,
  type PassCounters,
  type PassOutcome,
} from './managerDiagnostics/model';
export { CONCENTRATED_COHORT_SHARE, NEVER_ATTEMPTED_AFTER_MS } from './managerDiagnostics/findingTables';
export {
  describeStaffingVerdict,
  parseActionDetail,
  repeatedActions,
  stateAwareFeed,
  summarizeBoardStaffing,
  summarizePassLimits,
  summarizeSignoffs,
  type BoardStaffingVerdict,
  type PassLimits,
  type SignoffRollup,
  type UnauthorizedLaneReport,
} from './managerDiagnostics/summaries';
export { managerFindings } from './managerDiagnostics/findings';
export { buildManagerDiagnosticsReport, managerDiagnosticsSections } from './managerDiagnostics/report';
