import { beforeEach, describe, expect, it } from 'vitest';
import {
  createCrossHostState, CrossHostStateTooLargeError, MAX_INBOX_READ, MAX_SNAPSHOT_BYTES,
  type CheckpointSave, type CrossHostStore, type InboxMessage, type WorkforceKey,
} from './crossHostState';

const key: WorkforceKey = { tenantId: 7, applicationId: 'app', environment: 'preview' };
const OWNER = 'dev-a/c1';
const save = (expectedGeneration: number | null, extra: Partial<CheckpointSave> = {}): CheckpointSave =>
  ({ expectedGeneration, snapshotVersion: 1, snapshot: { n: expectedGeneration }, ownerHost: OWNER, saveId: `n-${expectedGeneration}`, ...extra });

/** An in-memory store with the SAME atomic semantics the repository's statements give (the SQL itself is proven in the PGlite test). */
function fakeStore(): CrossHostStore & { lastList: unknown } {
  let checkpoint: { generation: number; snapshot: Record<string, unknown>; ownerHost: string; lastSaveId: string } | null = null;
  const inbox: InboxMessage[] = [];
  const cursors = new Map<string, number>();
  const owns = (ownerHost: string) => checkpoint?.ownerHost === ownerHost;
  const store = {
    lastList: undefined as unknown,
    async getCheckpoint() {
      return checkpoint ? { generation: checkpoint.generation, snapshotVersion: 1, snapshot: checkpoint.snapshot, savedAt: 'now' } : null;
    },
    async getCheckpointHead() {
      return checkpoint ? { generation: checkpoint.generation, ownerHost: checkpoint.ownerHost, lastSaveId: checkpoint.lastSaveId } : null;
    },
    async insertCheckpoint(_k: WorkforceKey, s: CheckpointSave) {
      if (checkpoint) return null;
      checkpoint = { generation: 1, snapshot: s.snapshot, ownerHost: s.ownerHost, lastSaveId: s.saveId };
      return 1;
    },
    async updateCheckpoint(_k: WorkforceKey, expected: number, s: CheckpointSave) {
      if (!checkpoint || checkpoint.generation !== expected) return null;
      checkpoint = { generation: expected + 1, snapshot: s.snapshot, ownerHost: s.ownerHost, lastSaveId: s.saveId };
      return checkpoint.generation;
    },
    async insertInbox(_k: WorkforceKey, p: Parameters<CrossHostStore['insertInbox']>[1]) {
      if (inbox.some((m) => m.deliveryId === p.deliveryId)) return null;
      inbox.push({ seq: inbox.length + 1, deliveryId: p.deliveryId, fromAgent: p.fromAgent, event: p.event, summary: p.summary, payload: p.payload ?? null, fromRunId: p.fromRunId ?? null, originHost: p.originHost, createdAt: 'now' });
      return inbox.length;
    },
    async findInboxSeq(_k: WorkforceKey, deliveryId: string) {
      return inbox.find((m) => m.deliveryId === deliveryId)?.seq ?? null;
    },
    async listInbox(_k: WorkforceKey, read: Parameters<CrossHostStore['listInbox']>[1]) {
      store.lastList = read;
      if (!owns(read.ownerHost)) return null;
      return read.agentIds.map((agentId) => {
        const messages = inbox.filter((m) => m.seq > (cursors.get(agentId) ?? 0)).slice(0, read.limit);
        return { agentId, messages, scannedThrough: messages.length ? messages[messages.length - 1]!.seq : null, full: messages.length >= read.limit };
      });
    },
    async advanceCursor(_k: WorkforceKey, agentId: string, seq: number, ownerHost: string) {
      if (!owns(ownerHost)) return null;
      const next = Math.max(cursors.get(agentId) ?? 0, Math.min(seq, inbox.length));
      cursors.set(agentId, next);
      return next;
    },
  };
  return store;
}

const post = (deliveryId: string, originHost = 'dev-b') => ({ deliveryId, fromAgent: 'writer', event: 'draft.ready', summary: 's', originHost });
const seqs = async (state: ReturnType<typeof createCrossHostState>, agentId: string, ownerHost = OWNER) => {
  const read = await state.readInbox(key, { agentIds: [agentId], ownerHost });
  return read.ok ? read.batches[0]!.messages.map((m) => m.seq) : null;
};

let store: ReturnType<typeof fakeStore>;
let state: ReturnType<typeof createCrossHostState>;
beforeEach(async () => {
  store = fakeStore();
  state = createCrossHostState(store);
});

describe('crossHostState checkpoints', () => {
  it('creates at generation 1 and chains generations on each save', async () => {
    expect(await state.saveCheckpoint(key, save(null))).toEqual({ ok: true, generation: 1 });
    expect(await state.saveCheckpoint(key, save(1))).toEqual({ ok: true, generation: 2 });
    expect((await state.loadCheckpoint(key))?.generation).toBe(2);
  });

  it('loads null when nothing was saved', async () => {
    expect(await state.loadCheckpoint(key)).toBeNull();
  });

  it('regression: a stale generation conflicts, reports the current generation, owner and save nonce, and does not overwrite', async () => {
    await state.saveCheckpoint(key, save(null));
    await state.saveCheckpoint(key, save(1, { snapshot: { owner: 'a' } }));
    const result = await state.saveCheckpoint(key, save(1, { snapshot: { owner: 'b' }, ownerHost: 'dev-b/c9', saveId: 'theirs' }));
    expect(result).toEqual({ ok: false, conflict: { generation: 2, ownerHost: OWNER, lastSaveId: 'n-1' } });
    expect((await state.loadCheckpoint(key))?.snapshot).toEqual({ owner: 'a' });
  });

  it('regression: create-only with an existing row conflicts and keeps the row', async () => {
    await state.saveCheckpoint(key, save(null, { snapshot: { first: true } }));
    expect(await state.saveCheckpoint(key, save(null, { snapshot: { second: true } }))).toEqual({ ok: false, conflict: { generation: 1, ownerHost: OWNER, lastSaveId: 'n-null' } });
    expect((await state.loadCheckpoint(key))?.snapshot).toEqual({ first: true });
  });

  it('regression: naming a generation when no row exists conflicts instead of creating one', async () => {
    expect(await state.saveCheckpoint(key, save(3))).toEqual({ ok: false, conflict: { generation: null, ownerHost: null, lastSaveId: null } });
    expect(await state.loadCheckpoint(key)).toBeNull();
  });

  it('regression: refuses an oversize snapshot with a typed error and writes nothing', async () => {
    const big = { blob: 'x'.repeat(MAX_SNAPSHOT_BYTES) };
    await expect(state.saveCheckpoint(key, save(null, { snapshot: big }))).rejects.toBeInstanceOf(CrossHostStateTooLargeError);
    expect(await state.loadCheckpoint(key)).toBeNull();
  });

  it('refuses a field wider than its column', async () => {
    await expect(state.saveCheckpoint(key, save(null, { ownerHost: 'h'.repeat(129) }))).rejects.toMatchObject({ status: 413 });
  });
});

describe('crossHostState inbox', () => {
  it('regression: a duplicate deliveryId answers the same seq with duplicate: true and adds no row', async () => {
    await state.saveCheckpoint(key, save(null));
    expect(await state.postInbox(key, post('d-1'))).toEqual({ seq: 1, duplicate: false });
    expect(await state.postInbox(key, post('d-1'))).toEqual({ seq: 1, duplicate: true });
    expect(await seqs(state, 'editor')).toEqual([1]);
  });

  it('regression: the cursor never moves backwards, and never past the newest message', async () => {
    await state.saveCheckpoint(key, save(null));
    for (const id of ['a', 'b', 'c', 'd', 'e']) await state.postInbox(key, post(id));
    expect(await state.advanceCursor(key, 'editor', 5, OWNER)).toEqual({ ok: true, seq: 5 });
    expect(await state.advanceCursor(key, 'editor', 2, OWNER)).toEqual({ ok: true, seq: 5 });
    expect(await state.advanceCursor(key, 'editor', 99, OWNER)).toEqual({ ok: true, seq: 5 });
  });

  it('regression: one read answers every listener, each past its own cursor, ascending', async () => {
    await state.saveCheckpoint(key, save(null));
    for (const id of ['a', 'b', 'c']) await state.postInbox(key, post(id));
    await state.advanceCursor(key, 'editor', 1, OWNER);
    const read = await state.readInbox(key, { agentIds: ['editor', 'other'], ownerHost: OWNER });
    expect(read.ok && read.batches.map((b) => [b.agentId, b.messages.map((m) => m.seq), b.scannedThrough])).toEqual([['editor', [2, 3], 3], ['other', [1, 2, 3], 3]]);
  });

  it('regression: a host that does not own the checkpoint can post but not read or advance, and nothing moves', async () => {
    await state.saveCheckpoint(key, save(null));
    await state.postInbox(key, post('a'));
    expect(await state.readInbox(key, { agentIds: ['editor'], ownerHost: 'dev-b/c9' })).toEqual({ ok: false, ownerHost: OWNER });
    expect(await state.advanceCursor(key, 'editor', 1, 'dev-b/c9')).toEqual({ ok: false, ownerHost: OWNER });
    expect(await seqs(state, 'editor')).toEqual([1]);
  });

  it('regression: a deposed owner (another start claimed the checkpoint) is refused at its next read and advance', async () => {
    await state.saveCheckpoint(key, save(null));
    await state.saveCheckpoint(key, save(1, { ownerHost: 'dev-b/c2', saveId: 'claim-b' }));
    expect(await seqs(state, 'editor', OWNER)).toBeNull();
    expect(await state.advanceCursor(key, 'editor', 1, OWNER)).toEqual({ ok: false, ownerHost: 'dev-b/c2' });
    expect(await seqs(state, 'editor', 'dev-b/c2')).toEqual([]);
  });

  it('regression: with no checkpoint row nobody may read or advance', async () => {
    expect(await state.readInbox(key, { agentIds: ['editor'], ownerHost: OWNER })).toEqual({ ok: false, ownerHost: null });
    expect(await state.advanceCursor(key, 'editor', 1, OWNER)).toEqual({ ok: false, ownerHost: null });
  });

  it('regression: clamps the read size to 1..200', async () => {
    await state.saveCheckpoint(key, save(null));
    await state.readInbox(key, { agentIds: ['editor'], limit: 10_000, ownerHost: OWNER });
    expect(store.lastList).toMatchObject({ limit: MAX_INBOX_READ });
    await state.readInbox(key, { agentIds: ['editor'], limit: 0, ownerHost: OWNER });
    expect(store.lastList).toMatchObject({ limit: 1 });
  });

  it('regression: refuses an oversize payload', async () => {
    await expect(state.postInbox(key, { ...post('big'), payload: { blob: 'x'.repeat(70_000) } })).rejects.toMatchObject({ status: 413 });
  });
});
