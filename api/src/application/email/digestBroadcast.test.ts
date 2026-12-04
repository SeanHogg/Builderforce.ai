import { describe, expect, it, vi, beforeEach } from 'vitest';
import { runDigestBroadcast, type DigestRecipient, type DigestSendOutcome } from './digestBroadcast';

/**
 * The shared audience loop. `releaseDigest.test.ts` pins the weekly release digest through it;
 * these pin the primitive's own contract: run-key identity, resume, the per-run cap, and that
 * `onComplete` fires only when the whole audience was drained.
 */

interface FakeRun {
  id: string;
  noteKey: string;
  noteIds: string[];
  status: string;
  cursorUserId: string | null;
  recipients: number;
  sent: number;
  suppressed: number;
  failed: number;
}

const recipient = (n: number): DigestRecipient => ({
  id: `u${String(n).padStart(5, '0')}`,
  email: `u${n}@example.test`,
  displayName: `U${n}`,
  username: `u${n}`,
  locale: 'en',
});

class FakeDb {
  audience: DigestRecipient[] = [];
  runs: FakeRun[] = [];
  keys: string[] = [];

  select(columns?: Record<string, unknown>) {
    const wantsRun = !!columns && 'cursorUserId' in columns;
    const self = this;
    return {
      from: () => {
        if (wantsRun) {
          return {
            where: () => ({
              limit: async () => self.runs.filter((r) => r.status === 'running').slice(0, 1),
            }),
          };
        }
        let cursor: string | null = null;
        const builder: any = {
          where: () => {
            cursor = self.runs.find((r) => r.status === 'running')?.cursorUserId ?? null;
            return builder;
          },
          orderBy: () => builder,
          limit: async (n: number) => self.audience.filter((r) => (cursor ? r.id > cursor : true)).slice(0, n),
        };
        return builder;
      },
    };
  }

  insert() {
    const self = this;
    return {
      values: (row: { noteKey: string; noteIds: string[] }) => ({
        returning: async () => {
          self.keys.push(row.noteKey);
          const created: FakeRun = {
            id: `run-${self.runs.length + 1}`, noteKey: row.noteKey, noteIds: row.noteIds, status: 'running',
            cursorUserId: null, recipients: 0, sent: 0, suppressed: 0, failed: 0,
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
        where: async () => {
          const open = self.runs.find((r) => r.status === 'running');
          if (open) Object.assign(open, patch);
        },
      }),
    };
  }
}

async function runPaced<T>(fn: () => Promise<T>): Promise<T> {
  vi.useFakeTimers();
  try {
    const promise = fn();
    let settled = false;
    void promise.then(() => { settled = true; }, () => { settled = true; });
    while (!settled) await vi.advanceTimersByTimeAsync(5_000);
    return await promise;
  } finally {
    vi.useRealTimers();
  }
}

let fake: FakeDb;
beforeEach(() => { fake = new FakeDb(); });

const ok = async (): Promise<DigestSendOutcome> => 'sent';

describe('runDigestBroadcast', () => {
  it('opens a run keyed on the caller key and calls onComplete once after the audience is drained', async () => {
    fake.audience = Array.from({ length: 25 }, (_, i) => recipient(i + 1));
    const onComplete = vi.fn(async () => {});

    const result = await runPaced(() => runDigestBroadcast({
      db: fake as any, runKey: 'ai-brief:2026-12-04', contentIds: ['issue-1'], sendToRecipient: ok, onComplete,
    }));

    expect(fake.keys).toEqual(['ai-brief:2026-12-04']);
    expect(fake.runs[0]!.noteIds).toEqual(['issue-1']);
    expect(result).toEqual({ recipients: 25, sent: 25, suppressed: 0, failed: 0, complete: true });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(fake.runs[0]!.status).toBe('completed');
  });

  it('counts suppressed and rejected sends separately from sent', async () => {
    fake.audience = Array.from({ length: 6 }, (_, i) => recipient(i + 1));
    const outcomes: Array<() => Promise<DigestSendOutcome>> = [
      async () => 'sent', async () => 'suppressed', async () => 'suppressed',
      async () => { throw new Error('resend 500'); }, async () => 'sent', async () => 'sent',
    ];
    let call = 0;

    const result = await runPaced(() => runDigestBroadcast({
      db: fake as any, runKey: 'k', contentIds: [], sendToRecipient: () => outcomes[call++]!(),
    }));

    expect(result).toMatchObject({ recipients: 6, sent: 3, suppressed: 2, failed: 1, complete: true });
  });

  it('resumes the open run at its cursor and carries its totals', async () => {
    fake.audience = Array.from({ length: 30 }, (_, i) => recipient(i + 1));
    fake.runs.push({
      id: 'run-prior', noteKey: 'k', noteIds: [], status: 'running', cursorUserId: 'u00020',
      recipients: 20, sent: 20, suppressed: 0, failed: 0,
    });
    const send = vi.fn(ok);

    const result = await runPaced(() => runDigestBroadcast({
      db: fake as any, runKey: 'k', contentIds: [], sendToRecipient: send,
    }));

    expect(send).toHaveBeenCalledTimes(10);
    expect(result).toMatchObject({ recipients: 30, sent: 30, complete: true });
    expect(fake.runs).toHaveLength(1);
  });

  it('stops at the per-run cap, stays running and does NOT call onComplete', async () => {
    fake.audience = Array.from({ length: 2_050 }, (_, i) => recipient(i + 1));
    const onComplete = vi.fn(async () => {});

    const result = await runPaced(() => runDigestBroadcast({
      db: fake as any, runKey: 'k', contentIds: [], sendToRecipient: ok, onComplete,
    }));

    expect(result.recipients).toBe(2_000);
    expect(result.complete).toBe(false);
    expect(onComplete).not.toHaveBeenCalled();
    expect(fake.runs[0]!.status).toBe('running');
  });

  it('regression: an empty audience still completes the run and calls onComplete', async () => {
    const onComplete = vi.fn(async () => {});
    const result = await runDigestBroadcast({
      db: fake as any, runKey: 'k', contentIds: [], sendToRecipient: ok, onComplete,
    });
    expect(result).toEqual({ recipients: 0, sent: 0, suppressed: 0, failed: 0, complete: true });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
