import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context } from 'hono';
import type { HonoEnv } from '../../env';

const reportCaughtError = vi.fn();
vi.mock('../../application/observability/caughtErrorReporter', () => ({
  reportCaughtError: (...args: unknown[]) => reportCaughtError(...args),
}));

import { background } from './background';

function contextWithWaitUntil(): { c: Context<HonoEnv>; settled: () => Promise<unknown> } {
  const pending: Promise<unknown>[] = [];
  const c = { executionCtx: { waitUntil: (p: Promise<unknown>) => pending.push(p) } } as unknown as Context<HonoEnv>;
  return { c, settled: () => Promise.all(pending) };
}

describe('background', () => {
  beforeEach(() => {
    reportCaughtError.mockClear();
  });

  it('regression: reports a rejected unlabelled job under the default `background` label', async () => {
    const { c, settled } = contextWithWaitUntil();
    const failure = new Error('write failed');
    background(c, Promise.reject(failure));
    await settled();
    expect(reportCaughtError).toHaveBeenCalledWith(failure, {
      source: 'presentation/middleware/background.ts',
      operation: 'background',
    });
  });

  it('reports a rejected labelled job under its own label', async () => {
    const { c, settled } = contextWithWaitUntil();
    const failure = new Error('touch failed');
    background(c, [Promise.resolve(), Promise.reject(failure)], 'session.touch');
    await settled();
    expect(reportCaughtError).toHaveBeenCalledWith(failure, {
      source: 'presentation/middleware/background.ts',
      operation: 'session.touch',
    });
  });

  it('reports nothing when the work succeeds', async () => {
    const { c, settled } = contextWithWaitUntil();
    background(c, Promise.resolve('ok'));
    await settled();
    expect(reportCaughtError).not.toHaveBeenCalled();
  });
});
