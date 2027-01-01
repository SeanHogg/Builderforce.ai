/** A session's schedule runs its assigned agents too, after the app is up. */
import { describe, expect, it, vi } from 'vitest';
import { runScheduledPlay, type ScheduledPlayDeps } from './scheduledPlay';
import type { PlayOutcome, PlaySession } from './workspacePlay';

const run = (extra: Partial<ScheduledPlayDeps>, search = '?play=scheduled&run=r1') => runScheduledPlay({
  search, report: vi.fn(),
  play: () => ({ played: Promise.resolve({ status: 'no-agents' } as PlayOutcome), started: Promise.resolve(), cancel: vi.fn() }) as PlaySession<unknown>,
  ...extra,
});

describe('a scheduled run and the session\'s agents', () => {
  it('runs them when the session is due, and says how many ran', async () => {
    const answer = await run({ runAgents: async () => ({ ran: 2, failures: [] }) });
    expect(answer?.status).toBe('succeeded');
    expect(answer?.detail).toMatch(/2 scheduled agents ran$/);
  });

  it('fails by name when one did not succeed or they could not be read', async () => {
    expect(await run({ runAgents: async () => ({ ran: 1, failures: ['Scout: no model'] }) }))
      .toEqual({ status: 'failed', detail: 'the run started; the app declares no agents; 1 of 2 scheduled agents failed: Scout: no model' });
    expect((await run({ runAgents: async () => { throw new Error('offline'); } }))?.detail).toMatch(/due agents could not run: offline/);
  });

  it('leaves the report alone when none is assigned, and a wake for single objects runs none', async () => {
    expect((await run({ runAgents: async () => ({ ran: 0, failures: [] }) }))?.detail).toBe('the run started; the app declares no agents');
    const runAgents = vi.fn(async () => ({ ran: 1, failures: [] }));
    await run({ runAgents, runObjects: async () => ({ ran: 1, failures: [] }) }, '?play=scheduled&run=r1&session=0&objects=a');
    expect(runAgents).not.toHaveBeenCalled();
  });
});
