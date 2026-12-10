/**
 * The Operations API contract — the shapes of `GET/POST/PATCH /api/admin/operations*`.
 *
 * ONE definition, consumed by the api (registry, overview builder, margin computation, routes) and by
 * the Operations page (`frontend/src/components/admin/operations/operationsClient.ts`). Types and one
 * constant only, so it carries no runtime weight. Change a shape here, and only backward compatibly.
 */

export type OperationMode = 'event' | 'lazy' | 'manual';
export type OperationGroup = 'due' | 'maintenance' | 'insights' | 'billing' | 'integrations' | 'comms' | 'agents';
export type OperationTrigger = 'manual' | 'event' | 'lazy' | 'group';

/** The groups in the order the Operations page shows them. */
export const OPERATION_GROUPS: readonly OperationGroup[] = ['due', 'maintenance', 'insights', 'billing', 'integrations', 'comms', 'agents'];

/**
 * Every registered operation key. The Operations page names each one from the
 * `admin.operations.op.<key>` catalog entries; the api registry test and the frontend catalog test
 * both check against this list, so adding an operation fails until it is listed AND labelled.
 */
export const OPERATION_KEYS: readonly string[] = [
  'ad-insights', 'agent-benchmark', 'ai-brief', 'alerts', 'approval-expiry', 'audit-remediation', 'auto-exec',
  'backlog-disposition', 'billing-reconcile', 'board-sync', 'byo-health', 'campaign-send', 'canvas-triggers',
  'ceremonies', 'ceremonies-reap', 'collections', 'compare-price-review', 'cost-alerts', 'custom-domains', 'db-pressure', 'db-reclaim',
  'db-vacuum', 'deferred-dispatch', 'demo-reseed', 'demo-reseed-weekly', 'difficulty-router-training', 'escalation', 'eval-drift',
  'exec-reaper', 'execution-lifecycle-outbox', 'extension-billing', 'form-reminders', 'gh-actions-reconcile',
  'gh-agent-workflow-refresh', 'governance-auditor', 'hit-counters', 'hosted-listings', 'job-alerts',
  'job-board-applicant-import', 'job-sourcing-sync', 'knowledge-storage', 'ledger-sync', 'lens-snapshots',
  'llm-batch', 'llm-health', 'mailbox-automation', 'mailbox-push', 'manager', 'memory-embedding-backfill',
  'metric-rollups', 'monitors', 'object-registry', 'orphaned-draft-prs', 'otel-audit-export', 'passkey-challenges',
  'phone-allowance-grant', 'phone-number-rent', 'plan-change-notice', 'plan-price-migrate', 'points-redemption-retry',
  'pr-conduct', 'pr-merge', 'pr-ticket-reconciler', 'preview-eviction', 'project-fact-decay', 'proof-verdicts',
  'publisher-domains', 'qa-sweep', 'release-digest', 'replay-page-captures', 'replay-prescriptions', 'replay-rollup',
  'repo-activity', 'repo-delivery', 'reports', 'retention', 'run-anomaly-alerts', 'run-outcome-labels', 'security',
  'sequence-cadence', 'signature-reminders', 'social-publish', 'spawn-trial-reminders', 'specialist-evals',
  'sso-domains', 'stage-sandbox-reap', 'stakeholder-digest', 'stakeholder-escalations', 'stripe-webhook-events', 'tenant-storage-usage',
  'validator', 'webhook-retry', 'webscan', 'wf-gate', 'wf-triggers', 'youtube-upload',
];

export interface OperationLastRun {
  startedAt: string;
  finishedAt: string | null;
  ok: boolean | null;
  summary: string | null;
  actorUserId: string | null;
  trigger: OperationTrigger;
  durationMs: number | null;
}

export interface OperationView {
  key: string;
  group: OperationGroup;
  mode: OperationMode;
  after: string | null;
  /** A dependant is skipped when its `after` predecessor's last run failed. */
  skipIfAfterFailed: boolean;
  dispatches: boolean;
  available: boolean;
  enabled: boolean;
  staleAfterMs: number | null;
  stale: boolean;
  lastRun: OperationLastRun | null;
}

/** Read from KV only, never Neon. */
export interface OperationsIndicators {
  workWaitingSince: string | null;
  dueCount: number;
  dueSince: string | null;
  nextDueAt: string | null;
  stalled: Array<{ source: string; since: string }>;
}

export interface OperationsOverview {
  indicators: OperationsIndicators;
  groups: Array<{ group: OperationGroup; operations: OperationView[] }>;
}

export interface OperationRunResult {
  key: string;
  ok: boolean;
  summary: string | null;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  skipped?: 'disabled' | 'unavailable' | 'after_failed';
}

export interface MarginPlanLine {
  plan: 'pro' | 'teams' | 'agenthost' | 'api';
  revenueCents: number;
  aiCostCents: number;
  containerCostCents: number;
  storageCostCents: number;
  paymentFeeCents: number;
  marginPct: number | null;
}

export interface MarginOverview {
  /** YYYY-MM */
  month: string;
  targetPct: 70;
  plans: MarginPlanLine[];
  tenantsBelowTarget: Array<{ tenantId: string; name: string; plan: string; marginPct: number }>;
  databases: Array<{ project: 'core' | 'operational' | 'apps'; bytes: number; capBytes: number }>;
  /** Cached 15 minutes via getOrSetCached. */
  computedAt: string;
}

export * from './tenantDetail.js';
