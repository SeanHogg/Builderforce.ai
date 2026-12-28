/**
 * Durable governance policy snapshots (G09).
 *
 * The run-time gate resolver (`policyGates.ts`) used to hold the tenant's gates only in
 * a short-lived process cache: a restart, or a re-read failure past the ten-minute stale
 * window, left a managed project with no policy at all and refused the run. This module
 * persists every successfully read policy as a versioned `policy-snapshot` record in the
 * transactional local-first store, scoped to its tenant/project destination, together
 * with its validity window and its explicit offline permissions.
 *
 * The rules:
 *
 *   • A snapshot governs offline runs only while valid AND only when it was read with
 *     `allowOfflineRuns` — a tenant can forbid unmanaged offline execution.
 *   • A missing or expired REQUIRED policy fails closed for managed (bound) work,
 *     exactly as the server does.
 *   • Personal, never-connected work is governed by {@link PERSONAL_LOCAL_POLICY} — an
 *     explicit empty local policy, not an accidental absence of one.
 *   • Signing out must not strip policy from previously managed records: snapshots live
 *     in the durable store and are never cleared by sign-out or cache resets.
 */

import {
  newLocalRecord,
  UNBOUND_DESTINATION,
  type EntityDestination,
  type LocalFirstStore,
  type LocalRecord,
} from "@builderforce/local-first";
import type { PolicyGate } from "@builderforce/agent-tools";
import type { ShipPolicy } from "@builderforce/agent-tools/run-guards";
import type { ReadFailureKind } from "./policyReadFailure";

/** 2: snapshots may hold compact `sideEffect` gates (read from a server that was told `gates=2`). */
export const POLICY_SNAPSHOT_SCHEMA_VERSION = 2;

/** How long a durable snapshot still governs runs without a successful re-read. */
export const POLICY_SNAPSHOT_VALID_MS = 24 * 60 * 60_000;

export interface PolicySnapshotValue {
  gates: PolicyGate[];
  /** Who this policy governs: a tenant/project scope, or personal unbound work. */
  scope: "tenant" | "personal";
  fetchedAt: string;
  validUntil: string;
  /** What this snapshot permits while the platform is unreachable. */
  offlinePermissions: { allowOfflineRuns: boolean };
  /** The project's ship policy (PRD 48) as last read; absent/null = none recorded or none set. */
  shipPolicy?: ShipPolicy | null;
}

/**
 * The explicit policy for personal, never-bound work: no tenant gates, no hidden
 * defaults. Runs governed by it are local-only and carry no tenant obligations.
 */
export const PERSONAL_LOCAL_POLICY: Readonly<PolicySnapshotValue> = Object.freeze({
  gates: [],
  scope: "personal",
  fetchedAt: "",
  validUntil: "",
  offlinePermissions: { allowOfflineRuns: true },
});

/** The record id for a scope's snapshot — one current snapshot per scope. */
export function policySnapshotRecordId(scopeKey: string): string {
  return `policy-snapshot:${scopeKey}`;
}

function snapshotDestination(projectId: number | undefined): EntityDestination {
  return projectId == null ? UNBOUND_DESTINATION : { kind: "bound", projectId: String(projectId) };
}

/** Persist the gates just read as the scope's durable snapshot (replaces the previous one). */
export async function savePolicySnapshot(
  store: LocalFirstStore,
  deps: { deviceId: string; now?: () => Date },
  args: { scopeKey: string; projectId?: number; gates: PolicyGate[]; allowOfflineRuns?: boolean; validMs?: number },
): Promise<void> {
  const now = deps.now?.() ?? new Date();
  const value: PolicySnapshotValue = {
    gates: args.gates,
    scope: "tenant",
    fetchedAt: now.toISOString(),
    validUntil: new Date(now.getTime() + (args.validMs ?? POLICY_SNAPSHOT_VALID_MS)).toISOString(),
    offlinePermissions: { allowOfflineRuns: args.allowOfflineRuns ?? true },
  };
  const id = policySnapshotRecordId(args.scopeKey);
  await store.transact(async (tx) => {
    const existing = await tx.get<PolicySnapshotValue>("policy-snapshot", id);
    // A gate re-read keeps the ship policy the scope last recorded (`saveShipPolicySnapshot`).
    if (existing?.payload.shipPolicy !== undefined) value.shipPolicy = existing.payload.shipPolicy;
    const record: LocalRecord<PolicySnapshotValue> = existing
      ? { ...existing, version: existing.version + 1, updatedAt: value.fetchedAt, payload: value }
      : newLocalRecord<PolicySnapshotValue>({
          id,
          entityType: "policy-snapshot",
          deviceId: deps.deviceId,
          destination: snapshotDestination(args.projectId),
          occurredAt: value.fetchedAt,
          schemaVersion: POLICY_SNAPSHOT_SCHEMA_VERSION,
          payload: value,
        });
    await tx.put(record, existing ? existing.version : undefined);
    await tx.append({
      idempotencyKey: `policy-snapshot:update:${id}:${value.fetchedAt}`,
      clientEntityId: id,
      entityType: "policy-snapshot",
      operation: existing ? "update" : "create",
      schemaVersion: record.schemaVersion,
      occurredAt: value.fetchedAt,
      dependsOn: [],
      destination: record.destination,
      payload: value,
    });
  });
}

/**
 * Record the project's ship policy (PRD 48) on the scope's EXISTING gate snapshot. Never
 * creates one: a snapshot with no gates read would pass for "no gates" offline, so the
 * ship policy only rides a snapshot the gate read already made.
 */
export async function saveShipPolicySnapshot(
  store: LocalFirstStore,
  deps: { now?: () => Date },
  args: { scopeKey: string; shipPolicy: ShipPolicy | null },
): Promise<void> {
  const id = policySnapshotRecordId(args.scopeKey);
  const at = (deps.now?.() ?? new Date()).toISOString();
  await store.transact(async (tx) => {
    const existing = await tx.get<PolicySnapshotValue>("policy-snapshot", id);
    if (!existing) return;
    const payload: PolicySnapshotValue = { ...existing.payload, shipPolicy: args.shipPolicy };
    const record: LocalRecord<PolicySnapshotValue> = { ...existing, version: existing.version + 1, updatedAt: at, payload };
    await tx.put(record, existing.version);
    await tx.append({
      idempotencyKey: `policy-snapshot:ship:${id}:${at}`,
      clientEntityId: id,
      entityType: "policy-snapshot",
      operation: "update",
      schemaVersion: record.schemaVersion,
      occurredAt: at,
      dependsOn: [],
      destination: record.destination,
      payload,
    });
  });
}

/** The scope's durable snapshot, however old — the caller decides usability. */
export async function loadPolicySnapshot(
  store: LocalFirstStore,
  scopeKey: string,
): Promise<LocalRecord<PolicySnapshotValue> | undefined> {
  return store.read((tx) => tx.get<PolicySnapshotValue>("policy-snapshot", policySnapshotRecordId(scopeKey)));
}

/**
 * May this snapshot govern an offline run right now? Only a valid snapshot that permits
 * offline execution qualifies — anything else must fail closed for managed work.
 */
export function snapshotPermitsOfflineRun(value: PolicySnapshotValue, now: Date = new Date()): boolean {
  return snapshotMayGovern(value, "other", now);
}

/**
 * May this snapshot govern a run now, given WHY the live read failed? The ONE decision both
 * resolvers use. `allowOfflineRuns: false` never governs. When the platform is UNREACHABLE the
 * last-known policy governs even past `validUntil` (nothing newer can be read, let alone
 * enforced); for a refused key or any other failure the validity window still applies.
 */
export function snapshotMayGovern(value: PolicySnapshotValue, failure: ReadFailureKind, now: Date = new Date()): boolean {
  if (!value.offlinePermissions.allowOfflineRuns) return false;
  return failure === "unreachable" || now.toISOString() <= value.validUntil;
}

/**
 * The store-backed persistence port for `policyGates.configurePolicyGatesPersistence` —
 * the one line the composition root (extension activation) needs to make gate snapshots
 * durable. Structurally typed here so this module does not import the resolver.
 */
export function createPolicyGatesPersistence(
  store: LocalFirstStore,
  deps: { deviceId: string; now?: () => Date },
): {
  save(scopeKey: string, projectId: number | undefined, gates: PolicyGate[]): Promise<void>;
  load(scopeKey: string): Promise<PolicySnapshotValue | undefined>;
  saveShipPolicy(scopeKey: string, shipPolicy: ShipPolicy | null): Promise<void>;
} {
  return {
    save: (scopeKey, projectId, gates) => savePolicySnapshot(store, deps, { scopeKey, projectId, gates }),
    load: async (scopeKey) => (await loadPolicySnapshot(store, scopeKey))?.payload,
    saveShipPolicy: (scopeKey, shipPolicy) => saveShipPolicySnapshot(store, deps, { scopeKey, shipPolicy }),
  };
}
