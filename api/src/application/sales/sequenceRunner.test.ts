import { describe, expect, it, vi } from 'vitest';
import { sequenceDueSteps, sequenceNextDueAt } from '@builderforce/creation-canvas-contract';

vi.mock('../mailbox/mailboxService', () => ({ sendFromMailbox: vi.fn() }));
vi.mock('../social/socialService', () => ({ publishSocialPost: vi.fn(), resolvePublishableAccounts: vi.fn() }));
vi.mock('../activity/activityLog', () => ({ recordActivity: vi.fn(), SYSTEM_ACTOR: { type: 'system' } }));
// The key function is real (the runner and the check must key a contact identically); only the
// database read is replaced.
vi.mock('../marketing/suppression', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../marketing/suppression')>()),
  suppressedEmails: vi.fn(async () => new Set<string>()),
}));
// What follows a written board has its own test, on a real database (`boardWrittenDirectly.pglite.test.ts`).
vi.mock('../creation/boardWrittenDirectly', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../creation/boardWrittenDirectly')>()),
  boardWrittenDirectly: vi.fn(async () => undefined),
}));

import { runSequenceSweep } from './sequenceRunner';
import { boardWrittenDirectly } from '../creation/boardWrittenDirectly';
import { sendFromMailbox } from '../mailbox/mailboxService';
import { publishSocialPost } from '../social/socialService';
import { suppressedEmails } from '../marketing/suppression';
import { recordActivity } from '../activity/activityLog';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';

const NOW = new Date('2026-10-17T12:00:00.000Z');
const DAY = 86_400_000;

function fakeDb(rows: Array<Record<string, unknown>>, otherRows: Array<Record<string, unknown>> = []) {
  const selects: string[] = [];
  const updates: Array<Record<string, unknown>> = [];
  const batches: Array<Array<{ set: Record<string, unknown> }>> = [];
  const inserts: Array<Record<string, unknown>> = [];
  const chain = (result: unknown) => {
    const p = Promise.resolve(result);
    return Object.assign(p, { innerJoin: () => chain(result), where: () => chain(result), orderBy: () => chain(result), limit: () => p });
  };
  const db = {
    select: (fields: Record<string, unknown>) => {
      const isSweep = 'content' in fields;
      selects.push(isSweep ? 'sweep' : 'other');
      return { from: () => chain(isSweep ? rows : otherRows) };
    },
    update: () => ({ set: (set: Record<string, unknown>) => { updates.push(set); return { where: () => ({ set }) }; } }),
    insert: () => ({ values: async (row: Record<string, unknown>) => { inserts.push(row); return []; } }),
    batch: async (items: Array<{ set: Record<string, unknown> }>) => { batches.push(items); return []; },
  } as unknown as Db;
  return { db, selects, batches, updates, inserts };
}

const sequenceRow = (content: Record<string, unknown>) => ({
  id: 'seq-1', content, geometry: {}, sessionId: 'sess', tenantId: 1, sessionTitle: 'Board',
});

describe('runSequenceSweep — due-time gate', () => {
  it('an idle tick is ONE statement (the indexed due read) and writes nothing', async () => {
    const { db, selects, batches } = fakeDb([]);
    const r = await runSequenceSweep({} as Env, NOW, db);
    expect(selects).toEqual(['sweep']);
    expect(batches).toEqual([]);
    expect(r).toEqual({ sequences: 0, sent: 0, stopped: 0, failed: 0 });
  });

  it('stamps a running cadence with nothing due yet with its next step time, in one batch', async () => {
    const enrolledAt = new Date(NOW.getTime() - DAY);
    const { db, batches } = fakeDb([sequenceRow({
      sequenceState: 'running',
      steps: [{ dayOffset: 2, channel: 'email', subject: 's', body: 'b' }],
      enrolments: [{ contactRef: 'a@x.test', enrolledAtISO: enrolledAt.toISOString(), stepsSent: 0 }],
    })]);
    await runSequenceSweep({} as Env, NOW, db);
    expect(batches).toHaveLength(1);
    expect(batches[0]![0]!.set).toEqual({ nextDueAt: new Date(enrolledAt.getTime() + 2 * DAY) });
  });

  it('parks a cadence nobody will ever be due on far in the future (not NULL, which means "evaluate")', async () => {
    const { db, batches } = fakeDb([sequenceRow({ sequenceState: 'paused', steps: [], enrolments: [] })]);
    await runSequenceSweep({} as Env, NOW, db);
    expect((batches[0]![0]!.set.nextDueAt as Date).getUTCFullYear()).toBe(9999);
  });
});

describe('runSequenceSweep — do-not-contact', () => {
  const enrolledAt = new Date(NOW.getTime() - DAY).toISOString();
  const cadence = () => sequenceRow({
    sequenceState: 'running',
    steps: [{ dayOffset: 0, channel: 'email', subject: 'Hi {{name}}', body: 'Hello' }],
    enrolments: [
      { contactRef: 'Gone@x.test', name: 'Gone', enrolledAtISO: enrolledAt, stepsSent: 0 },
      { contactRef: 'ok@x.test', name: 'Ok', enrolledAtISO: enrolledAt, stepsSent: 0 },
    ],
  });

  it('sends nothing to a suppressed recipient, stops them for good, and still sends to everyone else', async () => {
    vi.mocked(sendFromMailbox).mockReset().mockResolvedValue({ ok: true, id: 'm1' } as never);
    vi.mocked(suppressedEmails).mockReset().mockResolvedValue(new Set(['gone@x.test']));
    const { db, updates } = fakeDb([cadence()], [{ tenantId: 1, id: 5 }]);

    const r = await runSequenceSweep({} as Env, NOW, db);

    expect(r).toMatchObject({ sent: 1, stopped: 1, failed: 0 });
    expect(sendFromMailbox).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendFromMailbox).mock.calls[0]![4]).toMatchObject({ to: 'ok@x.test' });
    // ONE batched check for the whole cadence, never one per recipient.
    expect(suppressedEmails).toHaveBeenCalledTimes(1);
    expect(vi.mocked(suppressedEmails).mock.calls[0]![2]).toEqual(['Gone@x.test', 'ok@x.test']);

    const saved = updates.find((u) => 'content' in u)!.content as { enrolments: Array<Record<string, unknown>>; sequenceState?: string };
    const [gone, ok] = saved.enrolments;
    expect(gone).toMatchObject({ contactRef: 'Gone@x.test', stepsSent: 0 });
    expect(gone!.stoppedAtISO).toBe(NOW.toISOString());
    expect(ok).toMatchObject({ contactRef: 'ok@x.test', stepsSent: 1 });
    // A recipient who was not stopped carries no stop: the contract normalises an absent one to ''.
    expect(ok!.stoppedAtISO).toBe('');
    // Stopped, not retryable: nothing is left due, and the cadence has run its course.
    expect(sequenceDueSteps({ state: 'running', steps: [{ dayOffset: 0, channel: 'email' }], enrolments: saved.enrolments }, NOW)).toHaveLength(0);
    expect(saved.sequenceState).toBe('completed');
  });

  it('still sends when nobody is suppressed', async () => {
    vi.mocked(sendFromMailbox).mockReset().mockResolvedValue({ ok: true, id: 'm1' } as never);
    vi.mocked(suppressedEmails).mockReset().mockResolvedValue(new Set());
    const { db } = fakeDb([cadence()], [{ tenantId: 1, id: 5 }]);
    const r = await runSequenceSweep({} as Env, NOW, db);
    expect(r).toMatchObject({ sent: 2, stopped: 0, failed: 0 });
    expect(sendFromMailbox).toHaveBeenCalledTimes(2);
  });

  /** One enrolment on one step of each channel, due now. */
  const stepOf = (channel: string) => sequenceRow({
    sequenceState: 'running',
    steps: [{ dayOffset: 0, channel, subject: 'Hello', body: 'Body' }],
    enrolments: [{ contactRef: 'Gone@x.test', name: 'Gone', enrolledAtISO: enrolledAt, stepsSent: 0 }],
  });

  it.each(['call', 'sms', 'task', 'social'])('stops a suppressed person on a %s step too, and creates no follow-up card', async (channel) => {
    vi.mocked(sendFromMailbox).mockReset();
    vi.mocked(suppressedEmails).mockReset().mockResolvedValue(new Set(['gone@x.test']));
    const { db, inserts, updates } = fakeDb([stepOf(channel)], [{ tenantId: 1, id: 5 }]);

    const r = await runSequenceSweep({} as Env, NOW, db);

    expect(r).toMatchObject({ sent: 0, stopped: 1, failed: 0 });
    expect(suppressedEmails).toHaveBeenCalledTimes(1);
    expect(inserts).toEqual([]);
    expect(sendFromMailbox).not.toHaveBeenCalled();
    // A social step never reaches the publisher for a suppressed person either.
    expect(publishSocialPost).not.toHaveBeenCalled();
    const saved = updates.find((u) => 'content' in u)!.content as { enrolments: Array<Record<string, unknown>> };
    expect(saved.enrolments[0]!.stoppedAtISO).toBe(NOW.toISOString());
  });

  it('regression: N due cadences across tenants resolve their mailboxes in ONE statement, not one per cadence', async () => {
    vi.mocked(sendFromMailbox).mockReset().mockResolvedValue({ ok: true, id: 'm1' } as never);
    vi.mocked(suppressedEmails).mockReset().mockResolvedValue(new Set());
    const rows = [1, 2, 3, 4].map((n) => ({ ...cadence(), id: `seq-${n}`, tenantId: n % 2 === 0 ? 1 : 2 }));
    const { db, selects } = fakeDb(rows, [{ tenantId: 1, id: 5 }, { tenantId: 2, id: 6 }]);
    await runSequenceSweep({} as Env, NOW, db);
    // The cadence read plus exactly one mailbox read for the four cadences.
    expect(selects).toEqual(['sweep', 'other']);
    const toMailbox = vi.mocked(sendFromMailbox).mock.calls.map((c) => c[3]);
    expect(new Set(toMailbox)).toEqual(new Set([5, 6]));
  });

  it('still creates the card for a call step when nobody is suppressed', async () => {
    vi.mocked(suppressedEmails).mockReset().mockResolvedValue(new Set());
    const { db, inserts } = fakeDb([stepOf('call')], [{ tenantId: 1, id: 5 }]);
    const r = await runSequenceSweep({} as Env, NOW, db);
    expect(r).toMatchObject({ sent: 1, stopped: 0 });
    expect(inserts).toHaveLength(1);
  });

  it('regression: a cadence that fails leaves the boards written before it refreshed, each once', async () => {
    vi.mocked(boardWrittenDirectly).mockClear();
    vi.mocked(suppressedEmails).mockReset().mockResolvedValue(new Set());
    vi.mocked(recordActivity).mockReset().mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('stopped'));
    const on = (id: string, sessionId: string) => ({ ...stepOf('call'), id, sessionId });
    const { db } = fakeDb([on('seq-1', 'one'), on('seq-2', 'one'), on('seq-3', 'two'), on('seq-4', 'three')], [{ tenantId: 1, id: 5 }]);
    await expect(runSequenceSweep({} as Env, NOW, db)).rejects.toThrow('stopped');
    expect(vi.mocked(boardWrittenDirectly).mock.calls.map(([, , board]) => board)).toEqual([
      { tenantId: 1, sessionId: 'one' }, { tenantId: 1, sessionId: 'two' },
    ]);
  });

  it('regression: a board whose only steps will be tried again is not refreshed', async () => {
    vi.mocked(boardWrittenDirectly).mockClear();
    vi.mocked(recordActivity).mockReset();
    vi.mocked(suppressedEmails).mockReset().mockResolvedValue(new Set());
    vi.mocked(sendFromMailbox).mockReset().mockResolvedValue({ ok: false, retryable: true, error: 'busy' } as never);
    const { db } = fakeDb([cadence()], [{ tenantId: 1, id: 5 }]);
    expect(await runSequenceSweep({} as Env, NOW, db)).toMatchObject({ sent: 0, stopped: 0, failed: 2 });
    expect(boardWrittenDirectly).not.toHaveBeenCalled();
  });

  it('matches and sends on the PARSED address: `Name <a@x.test>` is on the list as a@x.test', async () => {
    vi.mocked(sendFromMailbox).mockReset().mockResolvedValue({ ok: true, id: 'm1' } as never);
    vi.mocked(suppressedEmails).mockReset().mockResolvedValue(new Set(['gone@x.test']));
    const row = sequenceRow({
      sequenceState: 'running',
      steps: [{ dayOffset: 0, channel: 'email', subject: 'Hi', body: 'Hello' }],
      enrolments: [
        { contactRef: 'Gone Person <Gone@x.test>', name: 'Gone', enrolledAtISO: enrolledAt, stepsSent: 0 },
        { contactRef: 'Ok Person <ok@x.test>', name: 'Ok', enrolledAtISO: enrolledAt, stepsSent: 0 },
      ],
    });
    const { db } = fakeDb([row], [{ tenantId: 1, id: 5 }]);

    const r = await runSequenceSweep({} as Env, NOW, db);

    expect(r).toMatchObject({ sent: 1, stopped: 1 });
    expect(sendFromMailbox).toHaveBeenCalledTimes(1);
    // Mailed as the bare address, not the display-name form.
    expect(vi.mocked(sendFromMailbox).mock.calls[0]![4]).toMatchObject({ to: 'ok@x.test' });
  });

  it('does not write the erased address into the activity log; it names the sequence instead', async () => {
    vi.mocked(sendFromMailbox).mockReset();
    vi.mocked(recordActivity).mockReset();
    vi.mocked(suppressedEmails).mockReset().mockResolvedValue(new Set(['gone@x.test']));
    const { db } = fakeDb([stepOf('email')], [{ tenantId: 1, id: 5 }]);

    await runSequenceSweep({} as Env, NOW, db);

    expect(recordActivity).toHaveBeenCalledTimes(1);
    const entry = vi.mocked(recordActivity).mock.calls[0]![2];
    expect(entry.verb).toBe('sequence.send_failed');
    expect(JSON.stringify(entry)).not.toMatch(/gone@x\.test/i);
    expect(entry.summary).toContain('seq-1');
    expect(entry.metadata).toMatchObject({ sequenceId: 'seq-1' });
  });

  it('does not ask about a contact that cannot be on any list (a social handle)', async () => {
    vi.mocked(suppressedEmails).mockReset().mockResolvedValue(new Set());
    const row = sequenceRow({
      sequenceState: 'running',
      steps: [{ dayOffset: 0, channel: 'task', subject: 'x', body: 'y' }],
      enrolments: [{ contactRef: '@somebody', name: 'S', enrolledAtISO: enrolledAt, stepsSent: 0 }],
    });
    const { db } = fakeDb([row], [{ tenantId: 1, id: 5 }]);
    await runSequenceSweep({} as Env, NOW, db);
    expect(suppressedEmails).not.toHaveBeenCalled();
  });

  it('fails closed: if the suppression check errors nothing is sent and the cadence stays due', async () => {
    vi.mocked(sendFromMailbox).mockReset();
    vi.mocked(suppressedEmails).mockReset().mockRejectedValue(new Error('db down'));
    const { db, updates } = fakeDb([cadence()], [{ tenantId: 1, id: 5 }]);
    await runSequenceSweep({} as Env, NOW, db);
    expect(sendFromMailbox).not.toHaveBeenCalled();
    expect(updates).toEqual([]);
  });
});

describe('sequenceNextDueAt', () => {
  const seq = (enrolments: unknown[]) => ({
    state: 'running',
    steps: [{ dayOffset: 0, channel: 'email' }, { dayOffset: 3, channel: 'task' }],
    enrolments,
  });

  it('is the earliest pending step across people, and agrees with sequenceDueSteps', () => {
    const a = new Date(NOW.getTime() - 5 * DAY).toISOString();
    const b = new Date(NOW.getTime() - 1 * DAY).toISOString();
    const s = seq([
      { contactRef: 'a', enrolledAtISO: a, stepsSent: 2 },               // finished
      { contactRef: 'b', enrolledAtISO: b, stepsSent: 1 },               // step 2 at b + 3d
      { contactRef: 'c', enrolledAtISO: a, stepsSent: 0, repliedAtISO: a }, // replied
    ]);
    const next = sequenceNextDueAt(s)!;
    expect(next.getTime()).toBe(Date.parse(b) + 3 * DAY);
    expect(sequenceDueSteps(s, new Date(next.getTime() - 1))).toHaveLength(0);
    expect(sequenceDueSteps(s, next)).toHaveLength(1);
  });

  it('is null when the cadence is not running', () => {
    expect(sequenceNextDueAt({ ...seq([{ contactRef: 'a', enrolledAtISO: NOW.toISOString(), stepsSent: 0 }]), state: 'paused' })).toBeNull();
  });
});
