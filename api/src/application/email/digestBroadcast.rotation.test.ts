import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The optional caller limits of `runDigestBroadcast` (per-invocation `maxSends`, cumulative `totalSendCap`,
 * rotating `startAfterUserId`) and `lastCursorForKeyPrefix`. The operators of drizzle-orm are replaced by tagged
 * values so the fake database can evaluate the audience query; the existing `digestBroadcast.test.ts` keeps
 * pinning the default (release digest) behaviour.
 */
vi.mock('drizzle-orm', async (orig) => ({
  ...(await orig<typeof import('drizzle-orm')>()),
  and: (...args: unknown[]) => ({ op: 'and', args }),
  eq: (_column: unknown, value: unknown) => ({ op: 'eq', value }),
  isNotNull: () => ({ op: 'notnull' }),
  gt: (_column: unknown, value: unknown) => ({ op: 'gt', value }),
  lte: (_column: unknown, value: unknown) => ({ op: 'lte', value }),
  like: (_column: unknown, value: unknown) => ({ op: 'like', value }),
  ne: (_column: unknown, value: unknown) => ({ op: 'ne', value }),
  asc: () => ({ op: 'asc' }),
  desc: () => ({ op: 'desc' }),
}));

import { lastCursorForKeyPrefix, runDigestBroadcast, type DigestRecipient, type DigestSendOutcome } from './digestBroadcast';

interface FakeRun {
  id: string;
  noteKey: string;
  status: string;
  cursorUserId: string | null;
  recipients: number;
  sent: number;
  suppressed: number;
  failed: number;
  wrapped?: boolean;
}

type Tag = { op: string; value?: string; args?: Tag[] };

const user = (n: number): DigestRecipient => ({
  id: `u${String(n).padStart(2, '0')}`, email: `u${n}@example.test`, displayName: null, username: `u${n}`, locale: 'en',
});

const flatten = (tag: Tag): Tag[] => (tag.op === 'and' ? tag.args!.flatMap(flatten) : [tag]);

class FakeDb {
  audience: DigestRecipient[] = [];
  runs: FakeRun[] = [];
  previousCursor: string | null = null;

  select(columns: Record<string, unknown>) {
    const self = this;
    return {
      from: () => {
        if ('cursorUserId' in columns) {
          // The open run for THIS key: the first `eq` of the condition is the run key.
          return {
            where: (condition: Tag) => ({
              limit: async () => {
                const key = flatten(condition).find((t) => t.op === 'eq')?.value;
                return self.runs.filter((r) => r.status === 'running' && (key === undefined || r.noteKey === key)).slice(0, 1);
              },
            }),
          };
        }
        if ('cursor' in columns) {
          return { where: () => ({ orderBy: () => ({ limit: async () => (self.previousCursor ? [{ cursor: self.previousCursor }] : []) }) }) };
        }
        let tags: Tag[] = [];
        const builder = {
          where: (condition: Tag) => { tags = flatten(condition); return builder; },
          orderBy: () => builder,
          limit: async (n: number) => {
            const gt = tags.find((t) => t.op === 'gt')?.value;
            const lte = tags.find((t) => t.op === 'lte')?.value;
            return self.audience
              .filter((r) => (gt ? r.id > gt : true) && (lte ? r.id <= lte : true))
              .sort((a, b) => (a.id < b.id ? -1 : 1))
              .slice(0, n);
          },
        };
        return builder;
      },
    };
  }

  insert() {
    const self = this;
    return {
      values: (row: { noteKey: string; cursorUserId?: string }) => ({
        returning: async () => {
          const created: FakeRun = {
            id: `run-${self.runs.length + 1}`, noteKey: row.noteKey, status: 'running',
            cursorUserId: row.cursorUserId ?? null, recipients: 0, sent: 0, suppressed: 0, failed: 0, wrapped: false,
          };
          self.runs.push(created);
          return [{ id: created.id }];
        },
      }),
    };
  }

  update() {
    const self = this;
    return {
      set: (patch: Partial<FakeRun>) => ({
        where: async (condition: Tag) => {
          const tags = flatten(condition);
          const prefix = tags.find((t) => t.op === 'like')?.value;
          if (prefix !== undefined) {
            // Abandoning the OTHER still-running runs under a key prefix.
            const except = tags.find((t) => t.op === 'ne')?.value;
            for (const r of self.runs) {
              if (r.status === 'running' && r.noteKey.startsWith(prefix.replace(/%$/, '')) && r.noteKey !== except) Object.assign(r, patch);
            }
            return;
          }
          const id = tags.find((t) => t.op === 'eq')?.value;
          const target = self.runs.find((r) => r.id === id) ?? self.runs.find((r) => r.status === 'running');
          if (target) Object.assign(target, patch);
        },
      }),
    };
  }
}

async function runPaced<T>(start: () => Promise<T>): Promise<T> {
  vi.useFakeTimers();
  try {
    const promise = start();
    let settled = false;
    void promise.then(() => { settled = true; }, () => { settled = true; });
    while (!settled) await vi.advanceTimersByTimeAsync(5_000);
    return await promise;
  } finally {
    vi.useRealTimers();
  }
}

let fake: FakeDb;
let mailed: string[];
const send = async (recipient: DigestRecipient): Promise<DigestSendOutcome> => { mailed.push(recipient.id); return 'sent'; };

beforeEach(() => {
  fake = new FakeDb();
  fake.audience = Array.from({ length: 10 }, (_, i) => user(i + 1));
  mailed = [];
});

const run = (extra: Record<string, unknown> = {}) =>
  runPaced(() => runDigestBroadcast({ db: fake as never, runKey: 'ai-brief:2026-12-05', contentIds: [], sendToRecipient: send, ...extra }));

describe('maxSends (per invocation)', () => {
  it('regression: stops at the per-invocation ceiling, leaves the run open and resumes at its cursor', async () => {
    const onComplete = vi.fn(async () => {});
    const first = await run({ maxSends: 4, onComplete });
    expect(mailed).toEqual(['u01', 'u02', 'u03', 'u04']);
    expect(first).toMatchObject({ complete: false, recipients: 4 });
    expect(onComplete).not.toHaveBeenCalled();
    expect(fake.runs[0]!.status).toBe('running');

    mailed = [];
    const second = await run({ maxSends: 20, onComplete });
    expect(mailed).toEqual(['u05', 'u06', 'u07', 'u08', 'u09', 'u10']);
    expect(second.complete).toBe(true);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe('totalSendCap (daily)', () => {
  it('regression: never sends past the cap, closes the run and calls onCapReached instead of onComplete', async () => {
    const onComplete = vi.fn(async () => {});
    const onCapReached = vi.fn(async () => {});
    const result = await run({ maxSends: 20, totalSendCap: 7, onComplete, onCapReached });
    expect(mailed).toHaveLength(7);
    expect(result).toMatchObject({ complete: false, capReached: true, sent: 7 });
    expect(onCapReached).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
    expect(fake.runs[0]!.status).toBe('completed');
  });

  it('counts the cap across invocations (a resumed run only has what is left)', async () => {
    fake.runs.push({ id: 'run-0', noteKey: 'ai-brief:2026-12-05', status: 'running', cursorUserId: 'u05', recipients: 5, sent: 5, suppressed: 0, failed: 0 });
    const result = await run({ totalSendCap: 8 });
    expect(mailed).toEqual(['u06', 'u07', 'u08']);
    expect(result.capReached).toBe(true);
  });

  it('does not report the cap when the audience drained first', async () => {
    const result = await run({ totalSendCap: 50 });
    expect(result.complete).toBe(true);
    expect(result.capReached).toBeUndefined();
  });
});

describe('startAfterUserId (rotation)', () => {
  it('regression: starts after the origin, walks to the end, wraps to the start and stops at the origin', async () => {
    const result = await run({ startAfterUserId: 'u06' });
    expect(mailed).toEqual(['u07', 'u08', 'u09', 'u10', 'u01', 'u02', 'u03', 'u04', 'u05', 'u06']);
    expect(result.complete).toBe(true);
  });

  it('a capped rotation covers the audience over successive days without repeats within a day', async () => {
    const result = await run({ startAfterUserId: 'u06', totalSendCap: 6 });
    expect(mailed).toEqual(['u07', 'u08', 'u09', 'u10', 'u01', 'u02']);
    expect(result.capReached).toBe(true);
    expect(fake.runs[0]!.cursorUserId).toBe('u02');
  });

  it('resumes inside the wrapped leg when the saved cursor is below the origin', async () => {
    fake.runs.push({ id: 'run-0', noteKey: 'ai-brief:2026-12-05', status: 'running', cursorUserId: 'u02', recipients: 6, sent: 6, suppressed: 0, failed: 0 });
    const result = await run({ startAfterUserId: 'u06' });
    expect(mailed).toEqual(['u03', 'u04', 'u05', 'u06']);
    expect(result.complete).toBe(true);
  });

  it('opens a new run at the origin', async () => {
    await run({ startAfterUserId: 'u09', maxSends: 1 });
    expect(mailed).toEqual(['u10']);
    expect(fake.runs[0]!.cursorUserId).toBe('u10');
  });
});

describe('wrapped leg (stored, not inferred)', () => {
  it('regression: a head leg that stopped exactly at the origin (cursor === startAfter) resumes as DONE, with no re-mail', async () => {
    fake.runs.push({ id: 'run-0', noteKey: 'ai-brief:2026-12-05', status: 'running', cursorUserId: 'u06', recipients: 10, sent: 10, suppressed: 0, failed: 0, wrapped: true });
    const result = await run({ startAfterUserId: 'u06' });
    expect(mailed).toEqual([]);
    expect(result.complete).toBe(true);
    expect(fake.runs[0]!.status).toBe('completed');
  });

  it('without the stored flag the same cursor is a tail leg that has not started (the legacy behaviour is unchanged)', async () => {
    fake.runs.push({ id: 'run-0', noteKey: 'ai-brief:2026-12-05', status: 'running', cursorUserId: 'u06', recipients: 0, sent: 0, suppressed: 0, failed: 0, wrapped: false });
    await run({ startAfterUserId: 'u06', maxSends: 2 });
    expect(mailed).toEqual(['u07', 'u08']);
  });

  it('persists wrapped once the walk crosses from the tail to the head', async () => {
    await run({ startAfterUserId: 'u08', maxSends: 4 });
    expect(mailed).toEqual(['u09', 'u10', 'u01', 'u02']);
    expect(fake.runs[0]!.wrapped).toBe(true);
    expect(fake.runs[0]!.cursorUserId).toBe('u02');
  });

  it('keeps wrapped false while the walk is still in the tail leg', async () => {
    await run({ startAfterUserId: 'u02', maxSends: 3 });
    expect(mailed).toEqual(['u03', 'u04', 'u05']);
    expect(fake.runs[0]!.wrapped).toBe(false);
  });
});

describe('abandonStaleKeyPrefix', () => {
  it('regression: opening a new day\'s run closes every other still-running run under the prefix, and only those', async () => {
    fake.runs.push(
      { id: 'run-a', noteKey: 'ai-brief:2026-12-03', status: 'running', cursorUserId: 'u03', recipients: 3, sent: 3, suppressed: 0, failed: 0 },
      { id: 'run-b', noteKey: 'ai-brief:2026-12-04', status: 'running', cursorUserId: 'u01', recipients: 1, sent: 1, suppressed: 0, failed: 0 },
      { id: 'run-c', noteKey: 'release-digest:v9', status: 'running', cursorUserId: null, recipients: 0, sent: 0, suppressed: 0, failed: 0 },
    );
    await run({ maxSends: 1, abandonStaleKeyPrefix: 'ai-brief:' });
    const byId = (id: string) => fake.runs.find((r) => r.id === id)!;
    expect(byId('run-a').status).toBe('abandoned');
    expect(byId('run-b').status).toBe('abandoned');
    expect(byId('run-c').status).toBe('running');
    expect(fake.runs.find((r) => r.noteKey === 'ai-brief:2026-12-05')!.status).toBe('running');
  });

  it('does not abandon anything when resuming today\'s own open run', async () => {
    fake.runs.push(
      { id: 'run-old', noteKey: 'ai-brief:2026-12-04', status: 'running', cursorUserId: 'u01', recipients: 1, sent: 1, suppressed: 0, failed: 0 },
      { id: 'run-0', noteKey: 'ai-brief:2026-12-05', status: 'running', cursorUserId: 'u02', recipients: 2, sent: 2, suppressed: 0, failed: 0 },
    );
    await run({ maxSends: 1, abandonStaleKeyPrefix: 'ai-brief:' });
    expect(fake.runs.find((r) => r.id === 'run-old')!.status).toBe('running');
  });

  it('abandons nothing without the prefix (the release digest keeps its behaviour)', async () => {
    fake.runs.push({ id: 'run-old', noteKey: 'ai-brief:2026-12-04', status: 'running', cursorUserId: 'u01', recipients: 1, sent: 1, suppressed: 0, failed: 0 });
    await run({ maxSends: 1 });
    expect(fake.runs.find((r) => r.id === 'run-old')!.status).toBe('running');
  });
});

describe('prepareBatch', () => {
  it('is called with each batch BEFORE its sends, so consent can be read once per batch', async () => {
    const order: string[] = [];
    const prepareBatch = vi.fn(async (batch: DigestRecipient[]) => { order.push(`prepare:${batch.length}`); });
    const tracked = async (recipient: DigestRecipient): Promise<DigestSendOutcome> => { order.push(`send:${recipient.id}`); return 'sent'; };
    await run({ maxSends: 3, prepareBatch, sendToRecipient: tracked });
    expect(prepareBatch).toHaveBeenCalledTimes(1);
    expect(order[0]).toBe('prepare:3');
    expect(order.slice(1)).toEqual(['send:u01', 'send:u02', 'send:u03']);
  });
});

describe('lastCursorForKeyPrefix', () => {
  it('returns the latest earlier run\'s cursor, or null when there is none', async () => {
    fake.previousCursor = 'u42';
    expect(await lastCursorForKeyPrefix(fake as never, 'ai-brief:', 'ai-brief:2026-12-05')).toBe('u42');
    fake.previousCursor = null;
    expect(await lastCursorForKeyPrefix(fake as never, 'ai-brief:', 'ai-brief:2026-12-05')).toBeNull();
  });
});
