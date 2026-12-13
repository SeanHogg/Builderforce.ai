/**
 * crossHostState — the cross-host workforce store (AE-G093): ONE workforce's checkpoint and agent inbox, held by the
 * platform so a workforce can be resumed on another host and a host that does not own the workforce can still send it events.
 *
 * OWNERSHIP: LAST STARTER WINS. A start LOADS the checkpoint and then CLAIMS it: a save naming the generation it loaded, with
 * a per-start claim token (`<stable host id>/<per-start id>`) as `ownerHost`. Two tabs on one device therefore hold different
 * tokens. The previous owner learns it lost the next time it saves (a 409) or reads/advances the inbox (a 409 `not_owner`).
 * Only the owner reads the inbox; ANY host may post to it (a host that does not own the workforce is its event producer).
 * `readInbox` and `advanceCursor` carry the caller's `ownerHost` and the ownership test is INSIDE the statement that reads or
 * moves (`EXISTS … owner_host = $owner`), so no race opens between the check and the work. No checkpoint row: nobody owns it.
 * Cursors stay per agent, so no host-keyed cursor state exists: a new owner continues where the last one's agents stopped.
 *
 * - Checkpoint: one row per (tenant, application, environment) — an application declares one workforce per environment, so the
 *   workforce's name is not part of the key. `generation` is an optimistic-lock token: a save names the generation it last saw
 *   and is REFUSED (a conflict, 409) when another host moved it on; a save never overwrites another host's state.
 *   `expectedGeneration: null` is create-only. `saveId` is the save's nonce: a 409 reports the stored `lastSaveId`, so a host
 *   can tell its own save whose answer was lost (same nonce, one generation ahead) from another host's.
 * - Inbox: an append-only log. `deliveryId` makes a post idempotent.
 * - Cursor: how far one agent has consumed the inbox; monotonic and never past the newest message. A read also reports how far
 *   it SCANNED (`scannedThrough`), so a host whose agents are not woken by the messages still moves its cursors and retention runs.
 *
 * The routes depend on {@link CrossHostState}, never on a table. Atomicity is the storage port's job ({@link CrossHostStore});
 * the rules around it (sizes, create vs update, what a lost race answers) are here, pure over that port.
 */
import { StatusError } from '../../domain/shared/errors';

/** The workforce a call is about, inside the authenticated tenant. */
export interface WorkforceKey {
  tenantId: number;
  applicationId: string;
  environment: string;
}

export interface CheckpointRecord {
  generation: number;
  snapshotVersion: number;
  snapshot: Record<string, unknown>;
  savedAt: string;
}

/** Who holds the checkpoint, without its (up to 2 MB) snapshot. */
export interface CheckpointHead {
  generation: number;
  ownerHost: string;
  lastSaveId: string;
}

export interface CheckpointSave {
  /** The generation this host last saw; `null` creates the checkpoint and fails when one exists. */
  expectedGeneration: number | null;
  snapshotVersion: number;
  snapshot: Record<string, unknown>;
  /** The claim token of the start making this save. */
  ownerHost: string;
  /** This attempt's nonce, stored as `last_save_id` on success. */
  saveId: string;
  policyFingerprint?: string | undefined;
}

/** A conflict names the generation, owner AND last save nonce now on record, so a host can recognise its own lost response. */
export type CheckpointSaveResult =
  | { ok: true; generation: number }
  | { ok: false; conflict: { generation: number | null; ownerHost: string | null; lastSaveId: string | null } };

export interface InboxPost {
  deliveryId: string;
  fromAgent: string;
  event: string;
  summary: string;
  payload?: unknown;
  fromRunId?: string | undefined;
  /** The stable id of the posting host (audit only: the owner no longer posts, so nothing is excluded by it). */
  originHost: string;
}

export interface InboxMessage extends Required<Pick<InboxPost, 'deliveryId' | 'fromAgent' | 'event' | 'summary' | 'originHost'>> {
  seq: number;
  payload: unknown;
  fromRunId: string | null;
  createdAt: string;
}

export interface InboxRead {
  /** Every listener of the workforce, read in ONE call. */
  agentIds: string[];
  /** Messages per agent. */
  limit?: number | undefined;
  /** The caller's claim token: must be the checkpoint's owner. */
  ownerHost: string;
}

/** One agent's unread page. `scannedThrough` is the last seq the page covered (null: nothing to scan); `full`: more may follow. */
export interface InboxBatch {
  agentId: string;
  messages: InboxMessage[];
  scannedThrough: number | null;
  full: boolean;
}

/** The refusal of a read or advance by a host that does not own the workforce (`ownerHost`: who does, null = nobody yet). */
export interface NotOwner {
  ok: false;
  ownerHost: string | null;
}

/** What the storage adapter does atomically. Each method is ONE statement. */
export interface CrossHostStore {
  getCheckpoint(key: WorkforceKey): Promise<CheckpointRecord | null>;
  getCheckpointHead(key: WorkforceKey): Promise<CheckpointHead | null>;
  /** Insert generation 1; `null` when a row exists (nothing written). */
  insertCheckpoint(key: WorkforceKey, save: CheckpointSave): Promise<number | null>;
  /** `UPDATE … SET generation = generation + 1 WHERE generation = expected`; `null` when no row matched (nothing written). */
  updateCheckpoint(key: WorkforceKey, expected: number, save: CheckpointSave): Promise<number | null>;
  /** `INSERT … ON CONFLICT DO NOTHING`; `null` when `deliveryId` was already posted. */
  insertInbox(key: WorkforceKey, post: InboxPost): Promise<number | null>;
  findInboxSeq(key: WorkforceKey, deliveryId: string): Promise<number | null>;
  /** One batch per agent past its cursor, old enough to be safely ordered; `null` when `ownerHost` does not own the checkpoint (tested in the statement). */
  listInbox(key: WorkforceKey, read: { agentIds: string[]; limit: number; ownerHost: string }): Promise<InboxBatch[] | null>;
  /** Upsert with `GREATEST(existing, LEAST(seq, newest message))` and prune consumed old rows; `null` when `ownerHost` does not own the checkpoint (tested in the statement). */
  advanceCursor(key: WorkforceKey, agentId: string, seq: number, ownerHost: string): Promise<number | null>;
}

export interface CrossHostState {
  loadCheckpoint(key: WorkforceKey): Promise<CheckpointRecord | null>;
  saveCheckpoint(key: WorkforceKey, save: CheckpointSave): Promise<CheckpointSaveResult>;
  postInbox(key: WorkforceKey, post: InboxPost): Promise<{ seq: number; duplicate: boolean }>;
  readInbox(key: WorkforceKey, read: InboxRead): Promise<{ ok: true; batches: InboxBatch[] } | NotOwner>;
  advanceCursor(key: WorkforceKey, agentId: string, seq: number, ownerHost: string): Promise<{ ok: true; seq: number } | NotOwner>;
}

export const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;
export const MAX_PAYLOAD_BYTES = 64 * 1024;
export const MAX_SUMMARY_CHARS = 8000;
export const MAX_INBOX_READ = 200;
export const DEFAULT_INBOX_READ = 50;
export const MAX_AGENTS_PER_READ = 50;

/** Column widths (`schema/agents.ts`), stated once so the routes' validators and the use case agree. */
export const FIELD_LIMITS = {
  applicationId: 200, environment: 64, ownerHost: 128, policyFingerprint: 128, saveId: 64,
  deliveryId: 128, fromAgent: 64, event: 128, fromRunId: 128, originHost: 128, agentId: 64,
} as const;

/** A value or save the store refuses for size: 413, with a message written for the caller. */
export class CrossHostStateTooLargeError extends StatusError<413> {
  constructor(what: string, limit: string) {
    super(`${what} is over the limit of ${limit}.`, 413);
    this.name = 'CrossHostStateTooLargeError';
  }
}

/** UTF-8 size of a value's JSON (what the column will hold, near enough). */
export const jsonBytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value) ?? 'null').length;

/** Refuse a field longer than its column. */
export function assertWidth(name: keyof typeof FIELD_LIMITS, value: string | undefined): void {
  if (value !== undefined && value.length > FIELD_LIMITS[name]) throw new CrossHostStateTooLargeError(name, `${FIELD_LIMITS[name]} characters`);
}

/** Clamp a read size into 1..MAX_INBOX_READ. */
export const inboxLimit = (limit: number | undefined): number => Math.min(MAX_INBOX_READ, Math.max(1, Math.floor(limit ?? DEFAULT_INBOX_READ)));

function assertCheckpoint(save: CheckpointSave): void {
  assertWidth('ownerHost', save.ownerHost);
  assertWidth('saveId', save.saveId);
  assertWidth('policyFingerprint', save.policyFingerprint);
  if (jsonBytes(save.snapshot) > MAX_SNAPSHOT_BYTES) throw new CrossHostStateTooLargeError('The snapshot', `${MAX_SNAPSHOT_BYTES} bytes`);
}

function assertPost(post: InboxPost): void {
  assertWidth('deliveryId', post.deliveryId);
  assertWidth('fromAgent', post.fromAgent);
  assertWidth('event', post.event);
  assertWidth('fromRunId', post.fromRunId);
  assertWidth('originHost', post.originHost);
  if (post.summary.length > MAX_SUMMARY_CHARS) throw new CrossHostStateTooLargeError('The summary', `${MAX_SUMMARY_CHARS} characters`);
  if (post.payload !== undefined && jsonBytes(post.payload) > MAX_PAYLOAD_BYTES) throw new CrossHostStateTooLargeError('The payload', `${MAX_PAYLOAD_BYTES} bytes`);
}

export function createCrossHostState(store: CrossHostStore): CrossHostState {
  /** The refusal, naming who owns the checkpoint NOW (informational: the refusal itself was decided inside the statement). */
  async function notOwner(key: WorkforceKey): Promise<NotOwner> {
    return { ok: false, ownerHost: (await store.getCheckpointHead(key))?.ownerHost ?? null };
  }

  return {
    loadCheckpoint: (key) => store.getCheckpoint(key),

    async saveCheckpoint(key, save) {
      assertCheckpoint(save);
      const generation = save.expectedGeneration === null
        ? await store.insertCheckpoint(key, save)
        : await store.updateCheckpoint(key, save.expectedGeneration, save);
      if (generation !== null) return { ok: true, generation };
      // Lost the race (or the named generation does not exist): say where the row is now. Nothing was written.
      const head = await store.getCheckpointHead(key);
      return { ok: false, conflict: { generation: head?.generation ?? null, ownerHost: head?.ownerHost ?? null, lastSaveId: head?.lastSaveId ?? null } };
    },

    async postInbox(key, post) {
      assertPost(post);
      const seq = await store.insertInbox(key, post);
      if (seq !== null) return { seq, duplicate: false };
      const existing = await store.findInboxSeq(key, post.deliveryId);
      if (existing === null) throw new Error('The inbox refused a post as a duplicate but holds no such delivery.');
      return { seq: existing, duplicate: true };
    },

    async readInbox(key, read) {
      assertWidth('ownerHost', read.ownerHost);
      for (const agentId of read.agentIds) assertWidth('agentId', agentId);
      const batches = await store.listInbox(key, { agentIds: read.agentIds.slice(0, MAX_AGENTS_PER_READ), limit: inboxLimit(read.limit), ownerHost: read.ownerHost });
      return batches ? { ok: true, batches } : notOwner(key);
    },

    async advanceCursor(key, agentId, seq, ownerHost) {
      assertWidth('agentId', agentId);
      assertWidth('ownerHost', ownerHost);
      const moved = await store.advanceCursor(key, agentId, Math.max(0, Math.floor(seq)), ownerHost);
      return moved === null ? notOwner(key) : { ok: true, seq: moved };
    },
  };
}
