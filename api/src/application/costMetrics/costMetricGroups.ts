/**
 * The A4 cost-metric dimensions — registry data, not branches. Each entry says how a
 * usage row is assigned to a group (and, for `lever`, to an arm) in the one metrics
 * statement (`costMetricsStore.ts`). The SQL fragments are constants: a request selects
 * an entry by key, it never supplies SQL.
 *
 * Aliases the fragments may use: `u` = llm_usage_log, `o` = run_model_outcomes (LEFT
 * JOINed on execution id), `la` = the lever-arm lateral (lever grouping only).
 */
import { LEGACY_RUNTIME_IDS } from '@seanhogg/builderforce-local-inference';

export const COST_METRIC_GROUP_BYS = ['none', 'actionType', 'role', 'model', 'route', 'utilityEngine', 'lever', 'day'] as const;
export type CostMetricGroupBy = (typeof COST_METRIC_GROUP_BYS)[number];

export const COST_METRIC_WINDOWS = { '7d': 7, '30d': 30 } as const;
export type CostMetricWindow = keyof typeof COST_METRIC_WINDOWS;

export interface CostMetricGroupSpec {
  /** Group key expression. */
  key: string;
  /** Arm expression — '' for every grouping that has no arms. */
  arm: string;
  /** Extra FROM clause (the lever lateral), or ''. */
  join: string;
  /** Groups are a series, read in key order (ascending) rather than most expensive first. */
  series?: true;
}

/** One arm array of the `metadata.costLevers` stamp, as a safe set-returning source. */
const armArray = (arm: 'on' | 'off'): string =>
  `jsonb_array_elements_text(CASE WHEN jsonb_typeof(u.metadata->'costLevers'->'${arm}') = 'array' `
  + `THEN u.metadata->'costLevers'->'${arm}' ELSE '[]'::jsonb END)`;

const LEGACY_RUNTIMES = Object.entries(LEGACY_RUNTIME_IDS);

/** The engine segment of a `local/<engine>/<model>` row, with each retired spelling folded to its current id (INF-G019 drops this). */
const ENGINE_SEGMENT = `CASE ${LEGACY_RUNTIMES.map(([legacy, current]) => `WHEN split_part(u.model, '/', 2) = '${legacy}' THEN '${current}'`).join(' ')} ELSE split_part(u.model, '/', 2) END`;

/** `u.model` with a `local/<retired>/` prefix rewritten to the current runtime id, so one engine is one row. */
const FOLDED_MODEL = `CASE ${LEGACY_RUNTIMES.map(([legacy, current]) => `WHEN u.model LIKE 'local/${legacy}/%' THEN 'local/${current}/' || substr(u.model, ${`local/${legacy}/`.length + 1})`).join(' ')} ELSE u.model END`;

export const COST_METRIC_GROUPS: Readonly<Record<CostMetricGroupBy, CostMetricGroupSpec>> = {
  none:       { key: `'all'`, arm: `''`, join: '' },
  actionType: { key: `COALESCE(o.action_type, 'unattributed')`, arm: `''`, join: '' },
  role:       { key: `COALESCE(u.role, 'unattributed')`, arm: `''`, join: '' },
  // The model that served the call, as the ledger recorded it (a retired `local/synapse/…` ref folds into `local/bfi-serve/…`).
  model:      { key: `COALESCE(NULLIF(${FOLDED_MODEL}, ''), 'unattributed')`, arm: `''`, join: '' },
  // The run's pipeline route (`full` / `quick`, 1277); rows from unrouted runs are unattributed.
  route:      { key: `COALESCE(u.pipeline_route, 'unattributed')`, arm: `''`, join: '' },
  // PRD 42 · Part F — "On-device utility": utility calls by who served them. A device's own
  // call is a `local/<engine>/<model>` row (synced as `local` usage); anything else a utility
  // call went to is `cloud`. Rows of any other role are `other` (the UI leaves that bucket out).
  utilityEngine: {
    // Rows booked before the rename carry `local/synapse/…`; they join the `bfi-serve` group (INF-G019 drops this).
    key: `CASE WHEN u.role = 'utility' THEN CASE WHEN u.model LIKE 'local/%' THEN ${ENGINE_SEGMENT} ELSE 'cloud' END ELSE 'other' END`,
    arm: `''`,
    join: '',
  },
  // A row stamped with the A/B arms appears once per partially-rolled-out lever, in the
  // arm it ran under. Rows written before the stamp carry none and drop out here only.
  lever: {
    key: 'la.lever',
    arm: 'la.arm',
    join: [
      'CROSS JOIN LATERAL (',
      `  SELECT l AS lever, 'on' AS arm FROM ${armArray('on')} AS l`,
      '  UNION ALL',
      `  SELECT l AS lever, 'off' AS arm FROM ${armArray('off')} AS l`,
      ') la',
    ].join('\n'),
  },
  // UTC calendar day, 'YYYY-MM-DD'. `created_at` is a UTC `timestamp` (no zone), so the
  // text of its date part IS the UTC day — no session-zone conversion can shift it.
  day: { key: `to_char(u.created_at, 'YYYY-MM-DD')`, arm: `''`, join: '', series: true },
};

export function isCostMetricGroupBy(v: unknown): v is CostMetricGroupBy {
  return typeof v === 'string' && (COST_METRIC_GROUP_BYS as readonly string[]).includes(v);
}

export function isCostMetricWindow(v: unknown): v is CostMetricWindow {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(COST_METRIC_WINDOWS, v);
}
