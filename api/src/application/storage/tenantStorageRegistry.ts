/**
 * TENANT_STORAGE_REGISTRY: every table that holds a tenant's own data, declared ONCE,
 * and how each row joins back to its `tenant_id`. Adding a table to the storage cap is one
 * entry here; `measureTenantStorage` (the `tenant-storage-usage` operation) walks the list.
 *
 * DATA ONLY. The measuring (`tenantStorageMeasure.ts`), the cap (`tenantStorageCap.ts`) and
 * the persisted result (`tenantStorageUsageRepository.ts`) never name a table.
 *
 * TWO JOIN SHAPES. Most history tables carry `tenant_id` themselves ({@link TenantJoin}
 * `direct`). The big append-only ones do not: a chat message hangs off its chat and a canvas
 * event off its session, so they join to the PARENT's `tenant_id` (`parent`). Putting a
 * redundant tenant column on those tables would be a 3NF violation and a write-heavy
 * migration; the join is a primary-key lookup.
 *
 * WHICH ENDPOINT. `connection` is where the relation lives, same vocabulary as
 * `SWEPT_TABLES`: run telemetry and replay are on the operational endpoint, the rest on core.
 * In a single-database environment `transactional` resolves to core, so one list serves both.
 *
 * NOT HERE. Platform logs (`llm_usage_log`, audit, `operation_runs`) are the platform's own
 * cost, not a tenant's data, and are bounded by `SWEPT_TABLES`. Billing, auth and membership
 * rows are never measured: a tenant must always be able to pay and sign in.
 *
 * R2. Uploaded files live in the `UPLOADS` bucket under `<tenantId>/...`
 * (`tenantAssetStore.assetKey`); {@link R2_TENANT_PREFIXES} lists the prefixes whose object
 * sizes are added to the tenant's total.
 */

/** How one relation's rows are attributed to a tenant. */
export type TenantJoin =
  /** The relation carries the tenant id itself. */
  | { kind: 'direct'; tenantColumn: string }
  /** The relation joins to a parent row that carries the tenant id. */
  | { kind: 'parent'; foreignKey: string; parentRelation: string; parentKey: string; tenantColumn: string };

/** The two endpoints a registry relation can live on (see `SweptConnection`). */
export type StorageConnection = 'primary' | 'transactional';

export interface TenantStorageEntry {
  /** Stable id: reported in the operation's per-entry counts. */
  key: string;
  /** Physical relation name, as `pg_class` and `pg_column_size(t.*)` need it. */
  relation: string;
  connection: StorageConnection;
  join: TenantJoin;
}

const direct = (tenantColumn = 'tenant_id'): TenantJoin => ({ kind: 'direct', tenantColumn });
const parent = (foreignKey: string, parentRelation: string, parentKey = 'id', tenantColumn = 'tenant_id'): TenantJoin =>
  ({ kind: 'parent', foreignKey, parentRelation, parentKey, tenantColumn });

export const TENANT_STORAGE_REGISTRY: readonly TenantStorageEntry[] = [
  // Chat: the conversation, and the run steps that sit beside it on the operational endpoint.
  { key: 'brain_chats', relation: 'brain_chats', connection: 'primary', join: direct() },
  { key: 'brain_chat_messages', relation: 'brain_chat_messages', connection: 'primary', join: parent('chat_id', 'brain_chats') },
  { key: 'brain_chat_steps', relation: 'brain_chat_steps', connection: 'transactional', join: direct() },
  // Canvas: the session, its graph, its history and its conversation.
  { key: 'creation_sessions', relation: 'creation_sessions', connection: 'primary', join: direct() },
  { key: 'creation_session_objects', relation: 'creation_session_objects', connection: 'primary', join: parent('session_id', 'creation_sessions') },
  { key: 'creation_session_connections', relation: 'creation_session_connections', connection: 'primary', join: parent('session_id', 'creation_sessions') },
  { key: 'creation_session_events', relation: 'creation_session_events', connection: 'primary', join: parent('session_id', 'creation_sessions') },
  { key: 'creation_session_snapshots', relation: 'creation_session_snapshots', connection: 'primary', join: parent('session_id', 'creation_sessions') },
  { key: 'creation_session_timeline', relation: 'creation_session_timeline', connection: 'primary', join: parent('session_id', 'creation_sessions') },
  // Quality and feedback ingest.
  { key: 'error_groups', relation: 'error_groups', connection: 'primary', join: direct() },
  { key: 'error_events', relation: 'error_events', connection: 'primary', join: direct() },
  { key: 'feedback_submissions', relation: 'feedback_submissions', connection: 'primary', join: direct() },
  // Insights recordings (their bytes in R2 sit under `replay/t<tenantId>/`, counted by the R2 prefix below).
  { key: 'replay_recordings', relation: 'replay_recordings', connection: 'transactional', join: direct() },
  // Training datasets: scoped through their project.
  { key: 'ide_datasets', relation: 'ide_datasets', connection: 'primary', join: parent('project_id', 'projects') },
];

/**
 * SOFT-DELETED ROWS. Chats and canvas sessions are not removed when a user deletes them: the chat
 * is archived, the session is marked `deleted`. Those rows (and the children hanging off them)
 * are NOT the tenant's stored data any more, so the measurer skips them and a delete frees space
 * at the next measurement; `softDeletePurge` hard-deletes them {@link SOFT_DELETE_PURGE_AFTER_DAYS}
 * later. ONE rule per relation, read by both, so what the cap forgives is exactly what the purge
 * removes. Keyed by the relation that carries the flag; a `direct` entry on that relation and every
 * `parent` entry joined to it inherit the filter.
 *
 * `deleted(alias)` is SQL over registry constants only (never user input).
 */
export interface SoftDeleteRule {
  /** SQL predicate, true for a soft-deleted row of the relation aliased `alias`. */
  deleted: (alias: string) => string;
  /** Timestamp column that records when the row was soft-deleted (or last touched while deleted). */
  stampColumn: string;
}

/** Days a soft-deleted row is kept before it is hard-purged. */
export const SOFT_DELETE_PURGE_AFTER_DAYS = 7;

export const SOFT_DELETE_RULES: Readonly<Record<string, SoftDeleteRule>> = {
  // `DELETE /chats/:id` stamps `deleted_at`. An ARCHIVED chat (kept on purpose, or merged into
  // another) is not deleted: it still counts toward the cap and is never purged.
  brain_chats: { deleted: (a) => `${a}.deleted_at IS NOT NULL`, stampColumn: 'deleted_at' },
  creation_sessions: { deleted: (a) => `${a}.status = 'deleted'`, stampColumn: 'archived_at' },
};

/**
 * Object-key prefixes in the `UPLOADS` bucket that belong to one tenant. `{tenantId}` is
 * substituted by the measurer; the first segment of an asset key IS the tenant id.
 */
export const R2_TENANT_PREFIXES: readonly string[] = ['{tenantId}/', 'replay/t{tenantId}/'];
