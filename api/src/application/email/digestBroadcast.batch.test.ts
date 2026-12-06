import { describe, expect, it, vi } from 'vitest';

// The ceiling is the ONE table entry; a small value lets the test cross it without 2,000 sends.
vi.mock('../operations/batchSizes', () => ({ BATCH_SIZES: { 'release-digest': 4 } }));

import { runDigestBroadcast, type DigestRecipient } from './digestBroadcast';

const recipient = (n: number): DigestRecipient => ({
  id: `u${String(n).padStart(5, '0')}`, email: `u${n}@example.test`, displayName: `U${n}`, username: `u${n}`, locale: 'en',
});

/** The same run-row + audience-page fake `digestBroadcast.test.ts` uses, trimmed to what this needs. */
function fakeDb(audience: DigestRecipient[]) {
  const run = { id: 'run-1', noteKey: '', noteIds: [] as string[], status: 'running', cursorUserId: null as string | null, recipients: 0, sent: 0, suppressed: 0, failed: 0 };
  let created = false;
  return {
    select(columns?: Record<string, unknown>) {
      const wantsRun = !!columns && 'cursorUserId' in columns;
      return {
        from: () => {
          if (wantsRun) return { where: () => ({ limit: async () => (created ? [run] : []) }) };
          let cursor: string | null = null;
          const builder: any = {
            where: () => { cursor = run.cursorUserId; return builder; },
            orderBy: () => builder,
            limit: async (n: number) => audience.filter((r) => (cursor ? r.id > cursor : true)).slice(0, n),
          };
          return builder;
        },
      };
    },
    insert: () => ({ values: () => ({ returning: async () => { created = true; return [{ id: run.id }]; } }) }),
    update: () => ({ set: (patch: Record<string, unknown>) => ({ where: async () => { Object.assign(run, patch); } }) }),
  };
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

const audience = Array.from({ length: 10 }, (_, i) => recipient(i + 1));
const send = async () => 'sent' as const;

describe('runDigestBroadcast per-invocation ceiling', () => {
  it('regression: with no maxSends a run stops at BATCH_SIZES["release-digest"] and stays incomplete', async () => {
    const r = await runPaced(() => runDigestBroadcast({ db: fakeDb(audience) as never, runKey: 'k', contentIds: [], sendToRecipient: send }));
    expect(r).toMatchObject({ sent: 4, complete: false });
  });

  it('regression: an explicit maxSends under the ceiling is honoured', async () => {
    const r = await runPaced(() => runDigestBroadcast({ db: fakeDb(audience) as never, runKey: 'k', contentIds: [], sendToRecipient: send, maxSends: 2 }));
    expect(r).toMatchObject({ sent: 2, complete: false });
  });

  it('regression: a maxSends above the ceiling is clamped to BATCH_SIZES["release-digest"]', async () => {
    const r = await runPaced(() => runDigestBroadcast({ db: fakeDb(audience) as never, runKey: 'k', contentIds: [], sendToRecipient: send, maxSends: 100 }));
    expect(r).toMatchObject({ sent: 4, complete: false });
  });
});
