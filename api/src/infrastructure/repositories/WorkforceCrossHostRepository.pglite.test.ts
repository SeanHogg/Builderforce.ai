/**
 * The cross-host workforce store's SQL against REAL Postgres (PGlite): the compare-and-swap, the idempotent post, the
 * clamped monotonic cursor, the ownership test INSIDE the read and the advance, tenant scoping, the commit-lag guard,
 * `scannedThrough` and retention are all statements, so they are proven as statements. The schema is migrations 1410 + 1413.
 */
import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../database/connection';
import type { CheckpointSave, InboxPost, WorkforceKey } from '../../application/workforce/crossHostState';
import { workforceCrossHostRepository } from './WorkforceCrossHostRepository';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

let pg: PGlite;
let repo: ReturnType<typeof workforceCrossHostRepository>;

const A: WorkforceKey = { tenantId: 1, applicationId: 'app', environment: 'preview' };
const B: WorkforceKey = { tenantId: 2, applicationId: 'app', environment: 'preview' };
const OWN = 'dev-a/c1';
const save = (over: Partial<CheckpointSave> = {}): CheckpointSave => ({ expectedGeneration: null, snapshotVersion: 1, snapshot: { n: 1 }, ownerHost: OWN, saveId: 'n-1', ...over });
const post = (deliveryId: string, over: Partial<InboxPost> = {}): InboxPost => ({ deliveryId, fromAgent: 'writer', event: 'draft.ready', summary: 's', originHost: 'dev-b', ...over });

/** Make every row up to `seq` look `interval` old. */
const age = (upToSeq: number, interval: string) => pg.exec(`UPDATE workforce_inbox SET created_at = now() - interval '${interval}' WHERE seq <= ${upToSeq}`);
const remaining = async () => (await pg.query<{ seq: number | string }>('SELECT seq FROM workforce_inbox ORDER BY seq')).rows.map((row) => Number(row.seq));
/** Each listed agent's unread seqs (and scannedThrough), read as `owner`; null when the owner test refused. */
const list = async (key = A, agentIds = ['editor'], owner = OWN) => {
  const batches = await repo.listInbox(key, { agentIds, limit: 100, ownerHost: owner });
  return batches && Object.fromEntries(batches.map((b) => [b.agentId, { seqs: b.messages.map((m) => m.seq), through: b.scannedThrough }]));
};

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec('CREATE TABLE tenants (id integer PRIMARY KEY)');
  await pg.exec('INSERT INTO tenants (id) VALUES (1), (2)');
  for (const file of ['1410_workforce_cross_host_state.sql', '1413_workforce_checkpoint_save_id.sql']) {
    await pg.exec(readFileSync(new URL(`../../../migrations/${file}`, import.meta.url), 'utf8'));
  }
  repo = workforceCrossHostRepository(drizzle(pg) as unknown as Db);
});
afterAll(async () => { await pg.close(); });
beforeEach(async () => {
  await pg.exec('TRUNCATE workforce_inbox RESTART IDENTITY; TRUNCATE workforce_checkpoints; TRUNCATE workforce_inbox_cursors');
  await repo.insertCheckpoint(A, save());
});

describe('WorkforceCrossHostRepository checkpoints', () => {
  it('regression: the compare-and-swap moves the generation only for the generation named, and a stale one writes nothing', async () => {
    expect(await repo.updateCheckpoint(A, 1, save({ snapshot: { n: 2 }, ownerHost: 'dev-b/c2', saveId: 'n-2' }))).toBe(2);
    expect(await repo.updateCheckpoint(A, 1, save({ snapshot: { n: 99 }, ownerHost: 'dev-c/c3', saveId: 'n-3' }))).toBeNull();
    expect(await repo.getCheckpoint(A)).toMatchObject({ generation: 2, snapshot: { n: 2 } });
    expect(await repo.getCheckpointHead(A)).toEqual({ generation: 2, ownerHost: 'dev-b/c2', lastSaveId: 'n-2' });
  });

  it('regression: create-only on an existing row writes nothing', async () => {
    expect(await repo.insertCheckpoint(A, save({ snapshot: { second: true } }))).toBeNull();
    expect((await repo.getCheckpoint(A))?.snapshot).toEqual({ n: 1 });
  });

  it('regression: an update naming a generation when no row exists creates nothing', async () => {
    expect(await repo.updateCheckpoint(B, 3, save())).toBeNull();
    expect(await repo.getCheckpoint(B)).toBeNull();
  });
});

describe('WorkforceCrossHostRepository inbox', () => {
  it('regression: a duplicate deliveryId inserts nothing and finds the same seq', async () => {
    const first = await repo.insertInbox(A, post('d-1'));
    expect(first).toBe(1);
    expect(await repo.insertInbox(A, post('d-1'))).toBeNull();
    expect(await repo.findInboxSeq(A, 'd-1')).toBe(first);
    expect(await remaining()).toEqual([1]);
  });

  it('regression: the cursor is GREATEST (never back) and clamped to the newest message', async () => {
    for (const id of ['a', 'b', 'c']) await repo.insertInbox(A, post(id));
    expect(await repo.advanceCursor(A, 'editor', 2, OWN)).toBe(2);
    expect(await repo.advanceCursor(A, 'editor', 1, OWN)).toBe(2);
    expect(await repo.advanceCursor(A, 'editor', 99, OWN)).toBe(3);
    expect(await repo.advanceCursor(A, 'other', 99, OWN)).toBe(3);
  });

  it('regression: a cursor advanced on an empty log stays 0, so a later post is still unread', async () => {
    expect(await repo.advanceCursor(A, 'editor', 50, OWN)).toBe(0);
    await repo.insertInbox(A, post('late'));
    await age(1, '10 seconds');
    expect(await list()).toEqual({ editor: { seqs: [1], through: 1 } });
  });

  it('regression: one read answers every listener past its own cursor, ascending, rows of every origin', async () => {
    await repo.insertInbox(A, post('a'));
    await repo.insertInbox(A, post('b', { originHost: 'dev-a' }));
    await repo.insertInbox(A, post('c'));
    await age(3, '10 seconds');
    await repo.advanceCursor(A, 'editor', 1, OWN);
    expect(await list(A, ['editor', 'other'])).toEqual({ editor: { seqs: [2, 3], through: 3 }, other: { seqs: [1, 2, 3], through: 3 } });
  });

  it('regression: the lag guard keeps a row too young to be safely ordered out of the read', async () => {
    await repo.insertInbox(A, post('young'));
    expect(await list()).toEqual({ editor: { seqs: [], through: null } });
    await age(1, '10 seconds');
    expect(await list()).toEqual({ editor: { seqs: [1], through: 1 } });
  });

  it('regression: the owner test is inside the read and the advance: a deposed owner gets nothing, moves nothing and prunes nothing', async () => {
    for (const id of ['a', 'b']) await repo.insertInbox(A, post(id));
    await age(2, '8 days');
    expect(await repo.updateCheckpoint(A, 1, save({ ownerHost: 'dev-b/c2', saveId: 'claim-b' }))).toBe(2);
    expect(await list(A, ['editor'], OWN)).toBeNull();
    expect(await repo.advanceCursor(A, 'editor', 2, OWN)).toBeNull();
    expect(await remaining()).toEqual([1, 2]);
    expect((await pg.query('SELECT 1 FROM workforce_inbox_cursors')).rows).toHaveLength(0);
    expect(await list(A, ['editor'], 'dev-b/c2')).toMatchObject({ editor: { seqs: [1, 2] } });
  });

  it('regression: with no checkpoint row nobody owns the workforce: read and advance are refused', async () => {
    await repo.insertInbox(B, post('b-1'));
    expect(await list(B)).toBeNull();
    expect(await repo.advanceCursor(B, 'editor', 1, OWN)).toBeNull();
  });

  it('regression: tenant B cannot read, find, clamp against or overwrite tenant A\'s rows', async () => {
    await repo.insertInbox(A, post('d-1'));
    await age(1, '10 seconds');
    await repo.insertCheckpoint(B, save({ ownerHost: 'dev-z/c1' }));
    expect(await repo.updateCheckpoint(B, 9, save({ snapshot: { stolen: true } }))).toBeNull();
    expect((await repo.getCheckpoint(A))?.snapshot).toEqual({ n: 1 });
    expect(await list(B, ['editor'], 'dev-z/c1')).toEqual({ editor: { seqs: [], through: null } });
    expect(await repo.findInboxSeq(B, 'd-1')).toBeNull();
    expect(await repo.advanceCursor(B, 'editor', 99, OWN)).toBeNull(); // A's owner token owns nothing in B
    expect(await repo.insertInbox(B, post('d-1'))).toBe(2); // the same deliveryId is a different message in another tenant
    expect(await repo.advanceCursor(B, 'editor', 99, 'dev-z/c1')).toBe(2); // clamped by B's own newest message, not A's
    expect(await list(A)).toEqual({ editor: { seqs: [1], through: 1 } }); // A's cursor was untouched
  });
});

describe('WorkforceCrossHostRepository retention', () => {
  const seed = async (count: number) => { for (let i = 1; i <= count; i++) await repo.insertInbox(A, post(`d-${i}`)); };

  it('regression: single-host retention: a read reports scannedThrough, so advancing to it prunes consumed old rows with no other agent involved', async () => {
    await seed(3);
    await age(3, '8 days');
    const read = await repo.listInbox(A, { agentIds: ['editor'], limit: 100, ownerHost: OWN });
    expect(read![0]).toMatchObject({ scannedThrough: 3, full: false });
    await repo.advanceCursor(A, 'editor', read![0]!.scannedThrough!, OWN);
    expect(await remaining()).toEqual([]);
  });

  it('regression: consumed rows older than the window go, once EVERY live agent with a cursor is past them', async () => {
    await seed(3);
    await age(2, '8 days');
    await repo.advanceCursor(A, 'qa', 0, OWN);
    await repo.advanceCursor(A, 'editor', 2, OWN);
    expect(await remaining()).toEqual([1, 2, 3]); // qa has not read anything: nothing is below every cursor
    await repo.advanceCursor(A, 'qa', 1, OWN);
    expect(await remaining()).toEqual([2, 3]);
    await repo.advanceCursor(A, 'qa', 2, OWN);
    expect(await remaining()).toEqual([3]);
  });

  it('regression: a cursor untouched for over the window still protects unread messages', async () => {
    await seed(3);
    await age(2, '8 days');
    await repo.advanceCursor(A, 'gone', 0, OWN);
    await pg.exec(`UPDATE workforce_inbox_cursors SET updated_at = now() - interval '9 days' WHERE agent_id = 'gone'`);
    await repo.advanceCursor(A, 'editor', 2, OWN);
    expect(await remaining()).toEqual([1, 2, 3]);
  });

  it('regression: a row inside the retention window is kept however consumed it is', async () => {
    await seed(2);
    await repo.advanceCursor(A, 'editor', 2, OWN);
    expect(await remaining()).toEqual([1, 2]);
  });

  it('regression: pruning is scoped to the tenant that advanced', async () => {
    await seed(2);
    await repo.insertCheckpoint(B, save({ ownerHost: 'dev-z/c1' }));
    await repo.insertInbox(B, post('b-1'));
    await age(3, '8 days');
    await repo.advanceCursor(A, 'editor', 2, OWN);
    expect(await remaining()).toEqual([3]);
  });
});
