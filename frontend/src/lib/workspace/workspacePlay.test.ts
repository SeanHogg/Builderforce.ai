import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunSession } from '@/lib/runTarget/runTarget';

vi.mock('@/lib/workforce/tabWorkforces', () => ({ launchWorkforce: vi.fn(), workforceFor: vi.fn() }));

import { launchWorkforce, workforceFor } from '@/lib/workforce/tabWorkforces';
import { publishActiveRun, withdrawActiveRun } from '@/lib/runTarget/activeRun';
import { playSession, playWorkforce, requestPlay } from './workspacePlay';

const session = (): RunSession => ({ services: () => [] } as unknown as RunSession);

function launched({ state = 'pending', active = false, assignments = 0 }: { state?: string; active?: boolean; assignments?: number } = {}) {
  let accept!: (accepted: boolean) => void;
  const activated = new Promise<boolean>((resolve) => { accept = resolve; });
  const workforce = { assignments: vi.fn(() => Array.from({ length: assignments })), kickoff: vi.fn(() => ({ ok: true })) };
  const held = { org: { agents: [{ id: 'research' }] }, grants: { state: () => state, active: () => active, activated: () => activated }, workforce };
  return { held, workforce, accept };
}

const cleanups: Array<() => void> = [];
beforeEach(() => {
  vi.mocked(launchWorkforce).mockReset();
  vi.mocked(workforceFor).mockReset();
});
afterEach(() => { cleanups.splice(0).forEach((cleanup) => cleanup()); });

describe('playWorkforce (one Play)', () => {
  it('launches the team with start: true and reports the grant review — the runtime kicks it off after the Accept, not Play', async () => {
    const { held, workforce, accept } = launched();
    const run = session();
    vi.mocked(launchWorkforce).mockResolvedValue({ ok: true, launched: held as never, already: false });

    const outcome = await playWorkforce('p1', run);
    expect(launchWorkforce).toHaveBeenCalledTimes(1);
    expect(launchWorkforce).toHaveBeenCalledWith('p1', run, { start: true });
    expect(outcome).toEqual({ status: 'review', launched: held, already: false });

    // The kickoff after the Accept is the run's runtime's (launch { start: true }); Play never kicks the team off itself.
    accept(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(workforce.kickoff).not.toHaveBeenCalled();
    expect(launchWorkforce).toHaveBeenCalledTimes(1);
  });

  it('an accepted team (or one without a grant gate) is active; Play relaunches with start: true and never kicks off itself', async () => {
    const accepted = launched({ state: 'accepted', active: true });
    const run = session();
    vi.mocked(launchWorkforce).mockResolvedValue({ ok: true, launched: accepted.held as never, already: true });
    expect(await playWorkforce('p1', run)).toEqual({ status: 'active', launched: accepted.held, already: true });
    expect(launchWorkforce).toHaveBeenLastCalledWith('p1', run, { start: true });
    expect(accepted.workforce.kickoff).not.toHaveBeenCalled();

    const ungated = { ...launched().held, grants: undefined };
    vi.mocked(launchWorkforce).mockResolvedValue({ ok: true, launched: ungated as never, already: false });
    expect(await playWorkforce('p1', run)).toEqual({ status: 'active', launched: ungated, already: false });

    // A gate not yet active but past review (e.g. accepted, still activating) is reported active, not review.
    const activating = launched({ state: 'accepted', active: false });
    vi.mocked(launchWorkforce).mockResolvedValue({ ok: true, launched: activating.held as never, already: true });
    expect(await playWorkforce('p1', run)).toEqual({ status: 'active', launched: activating.held, already: true });
  });

  it('declined grants and a missing model are outcomes, not throws', async () => {
    const declined = launched({ state: 'declined' });
    vi.mocked(launchWorkforce).mockResolvedValue({ ok: true, launched: declined.held as never, already: true });
    expect(await playWorkforce('p1', session())).toEqual({ status: 'declined', launched: declined.held, already: true });
    const failed = launched({ state: 'failed' });
    vi.mocked(launchWorkforce).mockResolvedValue({ ok: true, launched: failed.held as never, already: false });
    expect(await playWorkforce('p1', session())).toEqual({ status: 'declined', launched: failed.held, already: false });
    vi.mocked(launchWorkforce).mockResolvedValue({ ok: false, code: 'no-model' });
    expect(await playWorkforce('p1', session())).toEqual({ status: 'no-model' });
    vi.mocked(launchWorkforce).mockResolvedValue({ ok: false, code: 'not-declared' });
    expect(await playWorkforce('p1', session())).toEqual({ status: 'no-agents' });
  });
});

describe('requestPlay (Play the next run the host publishes)', () => {
  const hold = (projectId: string, run: RunSession) => {
    publishActiveRun({ projectId, session: run, declined: [], blueprint: null });
    cleanups.push(() => withdrawActiveRun(projectId, run));
  };

  it('regression: a restart plays the NEW run, never the one it replaces', async () => {
    const { held } = launched({ state: 'accepted', active: true });
    vi.mocked(launchWorkforce).mockResolvedValue({ ok: true, launched: held as never, already: false });
    const old = session();
    hold('p2', old);
    const play = requestPlay('p2', { waitMs: 1_000 });
    expect(launchWorkforce).not.toHaveBeenCalled();
    const next = session();
    hold('p2', next);
    expect((await play.played)?.status).toBe('active');
    expect(launchWorkforce).toHaveBeenCalledWith('p2', next, { start: true });
    expect(launchWorkforce).not.toHaveBeenCalledWith('p2', old, expect.anything());
  });

  it('cancelled or timed out, it resolves undefined and launches nothing', async () => {
    const cancelled = requestPlay('p3', { waitMs: 1_000 });
    cancelled.cancel();
    expect(await cancelled.played).toBeUndefined();
    expect(await requestPlay('p4', { waitMs: 5 }).played).toBeUndefined();
    hold('p3', session());
    expect(launchWorkforce).not.toHaveBeenCalled();
  });
});

describe('playSession (the one Play every door calls)', () => {
  const hold = (projectId: string, run: RunSession) => {
    publishActiveRun({ projectId, session: run, declined: [], blueprint: null });
    cleanups.push(() => withdrawActiveRun(projectId, run));
  };

  it('asks for the workforce before the host starts the run, and plays the run that start publishes', async () => {
    const { held } = launched({ state: 'pending' });
    vi.mocked(launchWorkforce).mockResolvedValue({ ok: true, launched: held as never, already: false });
    const next = session();
    const startRun = vi.fn(() => { hold('p5', next); return 'started'; });
    const play = playSession('p5', startRun, { waitMs: 1_000 });
    expect(await play.started).toBe('started');
    expect((await play.played)?.status).toBe('review');
    expect(launchWorkforce).toHaveBeenCalledWith('p5', next, { start: true });
  });

  it('a run already up is played as it is (acceptHeld)', async () => {
    const { held } = launched({ state: 'accepted', active: true });
    vi.mocked(launchWorkforce).mockResolvedValue({ ok: true, launched: held as never, already: true });
    const run = session();
    hold('p6', run);
    expect((await playSession('p6', () => undefined, { acceptHeld: true }).played)?.status).toBe('active');
    expect(launchWorkforce).toHaveBeenCalledWith('p6', run, { start: true });
  });

  it('regression: a card is played by its own run, never by the run of another card of the project', async () => {
    const { held } = launched({ state: 'accepted', active: true });
    vi.mocked(launchWorkforce).mockResolvedValue({ ok: true, launched: held as never, already: false });
    const publish = (siteId: string, run: RunSession) => {
      publishActiveRun({ projectId: 'p8', siteId, session: run, declined: [], blueprint: null });
      cleanups.push(() => withdrawActiveRun('p8', run));
    };
    const play = playSession('p8', () => publish('other', session()), { waitMs: 1_000, siteId: 'mine' });
    await play.started;
    expect(launchWorkforce).not.toHaveBeenCalled();
    const mine = session();
    publish('mine', mine);
    expect((await play.played)?.status).toBe('active');
    expect(launchWorkforce).toHaveBeenCalledTimes(1);
    expect(launchWorkforce).toHaveBeenCalledWith('p8', mine, { start: true });
  });

  it('a start that throws cancels the Play', async () => {
    const play = playSession('p7', () => { throw new Error('no runtime'); }, { waitMs: 1_000 });
    await expect(play.started).rejects.toThrow('no runtime');
    expect(await play.played).toBeUndefined();
    hold('p7', session());
    expect(launchWorkforce).not.toHaveBeenCalled();
  });
});
