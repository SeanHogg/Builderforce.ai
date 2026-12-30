/**
 * The Operations registry — every piece of platform work an operator, an event or a read can
 * run, declared ONCE as data (docs/specs/zero-cost-platform.md §3.1).
 *
 * Nothing runs on a clock. Each operation carries a `mode` that says who runs it:
 *   • `event`  — the write that creates the work runs it (`waitUntil`); `triggeredBy` names the file.
 *   • `lazy`   — the read or next write does it; `triggeredBy` names the file.
 *   • `manual` — an operator runs it from the Operations page.
 * The Operations page and `POST /api/admin/operations/:key/run` read this list and nothing else,
 * so neither can drift from the other.
 *
 * The definitions live in `./groups/<group>.ts`, one file per group; this module holds the shape,
 * the aggregate list and the integrity check `operationRegistry.test.ts` enforces.
 *
 * ADDING AN OPERATION: append an entry to the group it belongs to. Nothing else changes.
 *
 * ORDER IS DECLARED, NEVER IMPLIED BY POSITION. An operation that must run after another names it
 * in `after` (same group). The Operations page sequences a group client-side in `after` order and
 * skips a dependant when `skipIfAfterFailed` and its predecessor failed; `runOperation` enforces the
 * same rule server-side from the predecessor's last recorded run.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { TickDispatchBudget } from '../runtime/tickDispatchBudget';
import type { OperationGroup, OperationMode, OperationTrigger } from '@builderforce/operations-contract';
import type { OperationResult } from './operationResult';
import type { OperationRunner } from './operationRunner';
import { AGENTS_OPERATIONS } from './groups/agents';
import { BILLING_OPERATIONS } from './groups/billing';
import { COMMS_OPERATIONS } from './groups/comms';
import { DUE_OPERATIONS } from './groups/due';
import { INSIGHTS_OPERATIONS } from './groups/insights';
import { INTEGRATIONS_OPERATIONS } from './groups/integrations';
import { MAINTENANCE_OPERATIONS } from './groups/maintenance';

// The mode/group/trigger vocabulary is part of the wire contract: defined ONCE in the shared package.
export { OPERATION_GROUPS } from '@builderforce/operations-contract';
export type { OperationGroup, OperationMode, OperationTrigger };
export type { OperationResult };

export interface OperationContext {
  env: Env;
  /** The ONE database client for this run. Every operation that talks to Neon takes it from here. */
  db: Db;
  /** Persisted per-operation switches, read once by the caller. */
  controls?: Readonly<Record<string, boolean>>;
  /** The ONE per-tenant dispatch ceiling for this run, shared by every operation that can start a billable run. */
  budget: TickDispatchBudget;
  /**
   * Run-time parameters from a caller that is itself an operation (storage pressure re-runs `retention`
   * at compressed windows), or a tenant-scoped "Sync now" (`tenantId`: the run touches one tenant only).
   */
  params?: { pressure?: number; noteIds?: string[]; tenantId?: number };
  /** Runs another operation by key, recorded like any other run. */
  runOperation: OperationRunner;
  /** The operation's own `batchSize` (rows per pass), from its definition; undefined when it declares none. */
  batchSize?: number;
}

export interface OperationDef {
  /** Stable slug: the log key AND the `:key` route param. */
  key: string;
  group: OperationGroup;
  mode: OperationMode;
  /** event/lazy only: the file that triggers it. A registry test fails without it. */
  triggeredBy?: string;
  /** How stale before the Operations page warns (retention: 2 d; `due` group: 1 h). */
  staleAfterMs?: number;
  /** event/lazy only: a trigger inside this window of the last start is dropped (a burst of writes runs the operation once). */
  minIntervalMs?: number;
  /** Rows one pass handles before it stops and reports the rest as pending (was a `MAX_*_PER_TICK` constant); handed to `run` as `ctx.batchSize`. */
  batchSize?: number;
  /** English one-liner; the admin panel localizes by key and falls back to this. */
  description: string;
  /** Key of a SAME-group operation that must settle before this one starts. */
  after?: string;
  /** Skip this operation when its `after` predecessor's last run failed. Only for a step that is harmful on top of a failed predecessor. */
  skipIfAfterFailed?: boolean;
  /** True when it can start billable agent runs across tenants: the operator confirms before running one. */
  dispatches?: boolean;
  /** Env-gated operations are reported unavailable, not run. */
  available?: (env: Env) => boolean;
  /** Run it. */
  run: (ctx: OperationContext) => Promise<OperationResult>;
}

/** Every operation, in group order. */
export const OPERATIONS: readonly OperationDef[] = [
  ...DUE_OPERATIONS,
  ...MAINTENANCE_OPERATIONS,
  ...INSIGHTS_OPERATIONS,
  ...BILLING_OPERATIONS,
  ...INTEGRATIONS_OPERATIONS,
  ...COMMS_OPERATIONS,
  ...AGENTS_OPERATIONS,
];

export function findOperation(key: string, defs: readonly OperationDef[] = OPERATIONS): OperationDef | undefined {
  return defs.find((def) => def.key === key);
}

/**
 * Registry integrity: one message per violation, an empty list is a valid registry.
 * Enforced by `operationRegistry.test.ts`. At runtime an invalid `after` degrades to "no ordering"
 * rather than blocking a run.
 */
export function validateOperationRegistry(defs: readonly OperationDef[]): string[] {
  const errors: string[] = [];
  const byKey = new Map(defs.map((def) => [def.key, def]));
  const modes: readonly string[] = ['event', 'lazy', 'manual'];
  const seen = new Set<string>();
  for (const def of defs) {
    if (seen.has(def.key)) errors.push(`${def.key}: duplicate key`);
    seen.add(def.key);
    if (!/^[a-z][a-z0-9-]*$/.test(def.key)) errors.push(`${def.key}: key must be route-safe (lowercase, digits, dashes)`);
    if (!def.mode || !modes.includes(def.mode)) errors.push(`${def.key}: missing or unknown \`mode\``);
    if ((def.mode === 'event' || def.mode === 'lazy') && !def.triggeredBy) errors.push(`${def.key}: ${def.mode} operation has no \`triggeredBy\``);
    if (def.mode === 'manual' && def.triggeredBy) errors.push(`${def.key}: manual operation must not declare \`triggeredBy\``);
    if (def.after === undefined) {
      if (def.skipIfAfterFailed) errors.push(`${def.key}: skipIfAfterFailed without an \`after\``);
      continue;
    }
    const target = byKey.get(def.after);
    if (def.after === def.key) errors.push(`${def.key}: \`after\` names itself`);
    else if (!target) errors.push(`${def.key}: \`after\` names unknown operation '${def.after}'`);
    else if (target.group !== def.group) errors.push(`${def.key}: \`after\` '${def.after}' is in group ${target.group}, not ${def.group}`);
  }
  for (const def of defs) {
    if (def.after === undefined || def.after === def.key) continue;
    const chain = new Set<string>([def.key]);
    for (let cur = byKey.get(def.after); cur; cur = cur.after === undefined ? undefined : byKey.get(cur.after)) {
      if (chain.has(cur.key)) { errors.push(`${def.key}: \`after\` chain forms a cycle through '${cur.key}'`); break; }
      chain.add(cur.key);
    }
  }
  return errors;
}
