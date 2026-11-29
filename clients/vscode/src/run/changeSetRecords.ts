/**
 * The change-set record model (G19), host-free: the stored shape, its indexes and the identity helpers.
 *
 * `runChangeSets.ts` captures and finalizes change sets, and through `gitChanges.ts` it needs the editor host. Readers of the
 * stored records (the run delta's attribution and records, run outcomes, commit attribution) need only what is here, so they load
 * — and unit-test — outside the extension host.
 */

import { createHash } from "node:crypto";
import { defineRecordIndex, stableEntityId, type ChangeSetValue } from "@builderforce/local-first";
import { normalizePath } from "../git/gitChangeModel";
import { isoDay } from "../git/changeSetLifecycle";
import { syncedRepositoryIdentity } from "../git/repoIdentity";
import type { ChangeAttribution } from "./runChangeBaseline";

/** What one repository's change-set record carries (extends the shared contract). */
export interface LocalChangeSetValue extends ChangeSetValue {
  /** Always stamped by the writer (the agent that ran), so required locally. */
  author: string;
  capturedAt: string;
  /**
   * The raw 16-hex repo key (the id's last field). Written on every new record; absent on records
   * stored before the field existed, which readers re-derive by parsing the legacy
   * `changeset:<runId>:<repoKey>` text id.
   */
  repoKey: string;
  files: Array<{ path: string; beforeHash?: string; afterHash?: string; patchManifestId?: string; attribution: ChangeAttribution; status: string }>;
}

/**
 * The attributed per-repository change sets of one repository (the lifecycle rows are in no group), keyed by the stored
 * (local) identity: what commit attribution reads instead of every change set on the device.
 */
export const CHANGE_SETS_BY_REPOSITORY = defineRecordIndex<LocalChangeSetValue>(
  "change-set", "vscode.changeSet.repository",
  (row) => ((row.payload as { kind?: unknown }).kind === "lifecycle" ? undefined : row.payload.repository),
);

/**
 * The same change sets grouped by repository AND the UTC day they were captured ({@link changeSetDayKey}): the run delta's
 * overlap test reads only the days of its own window, never a repository's whole history.
 */
export const CHANGE_SETS_BY_REPOSITORY_DAY = defineRecordIndex<LocalChangeSetValue>(
  "change-set", "vscode.changeSet.repositoryDay",
  (row) => ((row.payload as { kind?: unknown }).kind === "lifecycle" || typeof row.payload.capturedAt !== "string"
    ? undefined
    : changeSetDayKey(row.payload.repository, row.payload.capturedAt)),
);

/** {@link CHANGE_SETS_BY_REPOSITORY_DAY}'s key: the repository and the UTC day of an ISO time. */
export function changeSetDayKey(repository: string, iso: string): string {
  return `${repository}\n${isoDay(iso)}`;
}

/**
 * What the sync carries for a change set: the record with its repository named by {@link syncedRepositoryIdentity} (no
 * credentials, no local path). The stored record keeps the local identity, which this device's readers look repositories up by.
 */
export function syncedChangeSetPayload(payload: LocalChangeSetValue): LocalChangeSetValue {
  return { ...payload, repository: syncedRepositoryIdentity(payload.repository) };
}

/**
 * Every synced client id is a UUID (`isJournalEventId`), so the record id is the
 * deterministic UUID `stableEntityId('changeset:<runId>:<repoKey>')` — the same run and
 * repo key, written twice (here or on another device) is one record. Old records under
 * the legacy `changeset:<runId>:<repoKey>` text id stay readable.
 */
export function runChangeSetId(runId: string, repoRoot: string): string {
  return stableEntityId(`changeset:${runId}:${runChangeSetRepoKey(repoRoot)}`);
}

/** The raw 16-hex repo key a repository root names: the last field of the natural key, and the payload's `repoKey`. */
export function runChangeSetRepoKey(repoRoot: string): string {
  return createHash("sha256").update(normalizePath(repoRoot)).digest("hex").slice(0, 16);
}

/**
 * The run id a change set names: a payload `runId` wins; a legacy `changeset:<runId>:<repoKey>`
 * text id is parsed as the fallback (a UUID id is not parseable, so callers must prefer the payload).
 */
export function changeSetRunId(value: { id: string; runId?: string }): string {
  if (typeof value.runId === "string" && value.runId !== "") return value.runId;
  if (!value.id.startsWith("changeset:")) return "";
  const body = value.id.slice("changeset:".length);
  return body.slice(0, body.lastIndexOf(":"));
}

/**
 * The raw 16-hex repo key a change set names: a payload `repoKey` wins; a legacy
 * `changeset:<runId>:<repoKey>` text id is parsed (after its last colon) as the fallback.
 */
export function changeSetRepoKey(value: { id: string; repoKey?: string }): string {
  if (typeof value.repoKey === "string" && value.repoKey !== "") return value.repoKey;
  const body = value.id.startsWith("changeset:") ? value.id.slice("changeset:".length) : "";
  return body.slice(body.lastIndexOf(":") + 1);
}
