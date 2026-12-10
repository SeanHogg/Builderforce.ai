/**
 * The workforces this tab runs: a relaunch of a project waits for the predecessor's stop (its final checkpoint save) before it
 * starts and recovers, so the predecessor's last state is never overwritten by, or lost to, the new launch.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunSession } from '@/lib/runTarget/runTarget';

const start = vi.fn();
vi.mock('@builderforce/agent-workforce/browser', async () => ({
  startBrowserWorkforce: (...args: unknown[]) => start(...args),
  pageFetchSource: () => undefined,
  // The real follower: the start-up buffering is part of what these tests prove.
  createManifestFollower: (await import('../../../../packages/agent-workforce/src/manifestFollower')).createManifestFollower,
}));

import { launchWorkforce, stopWorkforce } from './browserWorkforces';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const session = () =>
  ({
    workforceHost: async () => ({ manifest: {} }),
    onState: () => () => undefined,
    services: () => [],
  }) as unknown as RunSession;

afterEach(async () => {
  await stopWorkforce('p', 'test over');
  start.mockReset();
});

describe('launchWorkforce', () => {
  it('regression: a relaunch waits for a predecessor that is still stopping (its final save), then starts', async () => {
    const order: string[] = [];
    let finishStop!: () => void;
    const slowStop = new Promise<void>((resolve) => (finishStop = resolve));
    const launched = (name: string, stopped: Promise<void>) => ({
      ok: true,
      org: { budget: {} },
      workforce: {
        setBudget: () => undefined,
        stop: async () => {
          order.push(`stop:${name}`);
          await stopped;
          order.push(`stopped:${name}`);
        },
      },
    });
    start
      .mockImplementationOnce(async () => (order.push('start:a'), launched('a', slowStop)))
      .mockImplementationOnce(async () => (order.push('start:b'), launched('b', Promise.resolve())));

    await launchWorkforce('p', session());
    // Its run ended elsewhere: the stop is under way and nobody awaits it.
    const stopping = stopWorkforce('p', 'The app stopped.');
    const second = launchWorkforce('p', session());
    await tick();
    await tick();
    expect(order).toEqual(['start:a', 'stop:a']);
    finishStop();
    await stopping;
    await second;
    expect(order).toEqual(['start:a', 'stop:a', 'stopped:a', 'start:b']);
  });

  it('regression: a budget edited while the workforce is still starting is applied right after it starts', async () => {
    const setBudget = vi.fn();
    let listener: { read(): (manifest: unknown) => void } | undefined;
    let finishStart!: () => void;
    start.mockImplementationOnce(
      () => new Promise((resolve) => (finishStart = () => resolve({ ok: true, org: { budget: {} }, workforce: { setBudget, stop: async () => undefined } }))),
    );
    const watching = {
      workforceHost: async () => ({ manifest: {} }),
      watchManifest: (sink: { read(): (manifest: unknown) => void }) => ((listener = sink), () => undefined),
      onState: () => () => undefined,
      services: () => [],
    } as unknown as RunSession;

    const launching = launchWorkforce('p', watching);
    await tick();
    await tick();
    // The edit lands before `startBrowserWorkforce` resolves.
    listener!.read()({ name: 'org', agents: { a: { role: 'writer' } }, capabilities: { workforce: { budget: { usdPerDay: 9 } } } });
    expect(setBudget).not.toHaveBeenCalled();
    finishStart();
    await launching;
    expect(setBudget).toHaveBeenCalledTimes(1);
    expect(setBudget.mock.calls[0]![0]).toMatchObject({ usdPerDay: 9 });
  });
});
