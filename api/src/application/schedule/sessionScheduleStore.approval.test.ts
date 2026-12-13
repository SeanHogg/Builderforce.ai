import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { OBJECT_SCHEDULES_MAX } from './objectSchedules';
import { approveAllObjects, objectScheduleFingerprint } from './approvedObjectSchedules';
import { approvalIntact } from '@builderforce/agent-workforce/grant-approval';

const reportCaughtError = vi.hoisted(() => vi.fn());
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError }));

const { loadScheduledSessionFacts, objectSchedulesInertReason } = await import('./sessionScheduleStore');
const { approveGrants } = await import('@builderforce/agent-workforce/grant-approval');

const one = [{ objectId: 'o1', title: 'o1', schedule: { enabled: true, everyMinutes: 15 as const, timezone: 'UTC' } }];

describe('objectSchedulesInertReason', () => {
  const unarmed = { scheduleNextRunAt: null };
  const approved = approveAllObjects(one);
  it('is null with no object schedules, or when the alarm is armed and everything is approved', () => {
    expect(objectSchedulesInertReason({ ...unarmed, scheduleSetBy: 'u' }, [], true, 'u')).toBeNull();
    expect(objectSchedulesInertReason({ scheduleNextRunAt: new Date(), scheduleSetBy: 'u', scheduleApprovedObjects: approved }, one, true, 'u')).toBeNull();
  });
  it('names the plan first (by the tenant entitlement), then no owner', () => {
    expect(objectSchedulesInertReason({ ...unarmed, scheduleSetBy: 'u' }, one, false, 'u')).toBe('plan');
    expect(objectSchedulesInertReason({ ...unarmed, scheduleSetBy: null }, one, true, 'u')).toBe('no_owner');
  });
  it('regression: "owner" only when somebody ELSE owns the schedule; the owner themself is told it is pending approval', () => {
    expect(objectSchedulesInertReason({ ...unarmed, scheduleSetBy: 'u' }, one, true, 'viewer')).toBe('owner');
    expect(objectSchedulesInertReason({ ...unarmed, scheduleSetBy: 'u' }, one, true, 'u')).toBe('pending_approval');
  });
  it('regression: an armed alarm still reports a card the owner has not approved', () => {
    expect(objectSchedulesInertReason({ scheduleNextRunAt: new Date(), scheduleSetBy: 'u', scheduleApprovedObjects: {} }, one, true, 'u')).toBe('pending_approval');
    expect(objectSchedulesInertReason({ scheduleNextRunAt: new Date(), scheduleSetBy: 'u', scheduleApprovedObjects: { o1: 'stale' } }, one, true, 'other')).toBe('owner');
  });
  it('regression: the owner, entitled, everything approved but no alarm armed is "not_armed", never silent', () => {
    expect(objectSchedulesInertReason({ ...unarmed, scheduleSetBy: 'u', scheduleApprovedObjects: approved }, one, true, 'u')).toBe('not_armed');
  });
});

describe('loadScheduledSessionFacts — what a wake runs as the owner', () => {
  const schedule = { enabled: true, everyMinutes: 60, timezone: 'UTC' };
  const cards = [
    { id: 'o1', content: { schedule: { enabled: true, everyMinutes: 15 } } },
    { id: 'o2', content: { schedule: { enabled: true, everyMinutes: 30 } } },
  ];
  const row = (over: Record<string, unknown>) => ({ tenantId: 7, status: 'active', schedule, scheduleSetBy: 'owner-1', scheduleGrantApproval: null, scheduleApprovedObjects: null, ...over });
  const load = (over: Record<string, unknown>) => loadScheduledSessionFacts(fakeDb([[row(over)], cards]) as unknown as Db, 's1');

  it('regression: only the object schedules the owner approved, at the cadence approved, run as them', async () => {
    const facts = await load({ scheduleApprovedObjects: { o1: objectScheduleFingerprint(one[0]!.schedule, JSON.stringify([null, null, null, null, null])), o2: 'an older cadence' } });
    expect(facts?.objectSchedules?.map((entry) => entry.objectId)).toEqual(['o1']);
  });
  it('regression: a board with cards and no approval runs none of them', async () => {
    expect((await load({}))?.objectSchedules).toEqual([]);
  });
  it('regression: a grant approval stamped by somebody other than the current owner is ignored', async () => {
    const grants = { name: 'g', autonomy: 'supervised' as const, agents: [], externalActions: [], alwaysApprove: [], sources: [], ceiling: {} };
    const approval = approveGrants(grants, 'previous-owner', new Date());
    expect(approvalIntact(approval)).toBe(true);
    expect((await load({ scheduleGrantApproval: approval }))?.grantApproval).toBeNull();
    expect((await load({ scheduleGrantApproval: approveGrants(grants, 'owner-1', new Date()) }))?.grantApproval?.approvedBy).toBe('owner-1');
  });
});

describe('loadScheduledSessionFacts — approvals of cards that no longer exist', () => {
  const schedule = { enabled: true, everyMinutes: 60, timezone: 'UTC' };
  const card = { id: 'o1', content: { schedule: { enabled: true, everyMinutes: 15 } } };
  const fp = objectScheduleFingerprint(one[0]!.schedule, JSON.stringify([null, null, null, null, null]));
  const row = (approved: unknown) => ({ tenantId: 7, status: 'active', schedule, scheduleSetBy: 'owner-1', scheduleGrantApproval: null, scheduleApprovedObjects: approved });

  it('regression: an approval for a deleted card is dropped from the stored set', async () => {
    const db = fakeDb([[row({ o1: fp, gone: 'x' })], [card], []]);
    await loadScheduledSessionFacts(db as unknown as Db, 's1');
    const write = db.calls.find((call) => call.kind === 'update');
    expect(write).toBeDefined();
    const { params } = new PgDialect().sqlToQuery((write?.payload as { scheduleApprovedObjects: SQL }).scheduleApprovedObjects);
    expect(params).toEqual(['gone']);
  });
  it('regression: the prune removes ONLY the stale keys in SQL and never writes back a whole stale snapshot', async () => {
    const db = fakeDb([[row({ o1: fp, gone: 'x', alsoGone: 'y' })], [card], []]);
    await loadScheduledSessionFacts(db as unknown as Db, 's1');
    const payload = (db.calls.find((call) => call.kind === 'update')?.payload ?? {}) as { scheduleApprovedObjects: SQL };
    const { sql: text, params } = new PgDialect().sqlToQuery(payload.scheduleApprovedObjects);
    expect(text).toContain(' - ARRAY[');
    expect(params).toEqual(['gone', 'alsoGone']);
    expect(params).not.toContain('o1');
    expect(params).not.toContain(fp);
    const where = new PgDialect().sqlToQuery(db.calls.find((call) => call.kind === 'update')?.where as SQL);
    expect(where.params).toContain(7);
    expect(where.params).toContain('s1');
  });
  it('regression: the cap is judged on the RAW rows, so a malformed row among them cannot let a cut list prune approvals', async () => {
    const valid = Array.from({ length: OBJECT_SCHEDULES_MAX - 1 }, (_, index) => ({ id: `c${index}`, content: { schedule: { enabled: true, everyMinutes: 15 } } }));
    const malformed = { id: 'bad', content: { schedule: { enabled: 'true', everyMinutes: 15 } } };
    const db = fakeDb([[row({ gone: 'x' })], [malformed, ...valid]]);
    await loadScheduledSessionFacts(db as unknown as Db, 's1');
    expect(db.calls.some((call) => call.kind === 'update')).toBe(false);
  });
  it('regression: a list cut at the cap cannot show which approvals are stale, so nothing is pruned', async () => {
    const many = Array.from({ length: OBJECT_SCHEDULES_MAX }, (_, index) => ({ id: `c${index}`, content: { schedule: { enabled: true, everyMinutes: 15 } } }));
    const db = fakeDb([[row({ gone: 'x' })], many]);
    await loadScheduledSessionFacts(db as unknown as Db, 's1');
    expect(db.calls.some((call) => call.kind === 'update')).toBe(false);
  });
  it('regression: the object read is ordered by id, so a capped list is deterministic', async () => {
    const db = fakeDb([[row({ o1: fp })], [card]]);
    await loadScheduledSessionFacts(db as unknown as Db, 's1');
    expect(db.calls[1]?.chain).toContain('orderBy');
    expect(db.calls[1]?.orderBy).toHaveLength(1);
    const { sql: ordering } = new PgDialect().sqlToQuery(db.calls[1]?.orderBy?.[0] as SQL);
    expect(ordering).toContain('"id"');
    expect(ordering).toContain('asc');
  });
  it('regression: a read that found no object schedules (an outage degrades to none) never wipes the owner\'s approvals', async () => {
    const db = fakeDb([[row({ o1: fp })], []]);
    await loadScheduledSessionFacts(db as unknown as Db, 's1');
    expect(db.calls.some((call) => call.kind === 'update')).toBe(false);
  });
  it('nothing stale, nothing written', async () => {
    const db = fakeDb([[row({ o1: fp })], [card]]);
    await loadScheduledSessionFacts(db as unknown as Db, 's1');
    expect(db.calls.some((call) => call.kind === 'update')).toBe(false);
  });
});
