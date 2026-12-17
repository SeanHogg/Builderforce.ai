import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';

const reported: Array<{ error: unknown; ctx: { source: string; operation: string; context: unknown } }> = [];
vi.mock('../../../application/observability/caughtErrorReporter', () => ({
  reportCaughtError: (error: unknown, ctx: { source: string; operation: string; context: unknown }) => { reported.push({ error, ctx }); },
}));

import { holdReleaser } from './backgroundHoldRelease';

const ctxWith = (waits: Promise<unknown>[]) =>
  ({ executionCtx: { waitUntil: (p: Promise<unknown>) => waits.push(p) } }) as unknown as Context<HonoEnv>;
const depsOf = (releaseHold: (t: number, h: string) => Promise<unknown>) => ({ releaseHold: vi.fn(releaseHold) });

beforeEach(() => { reported.length = 0; });

describe('holdReleaser — the ONE background hold release', () => {
  it('regression: releases the hold off the response path with the deps given', async () => {
    const defaultDeps = vi.fn(() => depsOf(async () => true));
    const release = holdReleaser({ source: 'src/x.ts', operation: 'releaseX', defaultDeps });
    const waits: Promise<unknown>[] = [];
    const d = depsOf(async () => true);
    release(ctxWith(waits), 7, 'hold-1', d);
    await Promise.all(waits);
    expect(d.releaseHold).toHaveBeenCalledWith(7, 'hold-1');
    expect(waits).toHaveLength(1);
    expect(defaultDeps).not.toHaveBeenCalled();
  });

  it('regression: omitted deps are built from the request by the wallet\'s default wiring', async () => {
    const wired = depsOf(async () => true);
    const defaultDeps = vi.fn(() => wired);
    const release = holdReleaser({ source: 'src/x.ts', operation: 'releaseX', defaultDeps });
    const waits: Promise<unknown>[] = [];
    const c = ctxWith(waits);
    release(c, 7, 'hold-1');
    await Promise.all(waits);
    expect(defaultDeps).toHaveBeenCalledWith(c);
    expect(wired.releaseHold).toHaveBeenCalledWith(7, 'hold-1');
  });

  it('regression: a null or undefined hold is a no-op', () => {
    const release = holdReleaser({ source: 'src/x.ts', operation: 'releaseX', defaultDeps: () => depsOf(async () => true) });
    const waits: Promise<unknown>[] = [];
    const d = depsOf(async () => true);
    release(ctxWith(waits), 7, null, d);
    release(ctxWith(waits), 7, undefined, d);
    expect(d.releaseHold).not.toHaveBeenCalled();
    expect(waits).toHaveLength(0);
  });

  it('regression: a failed release is REPORTED under the wallet\'s source and operation, never thrown', async () => {
    const release = holdReleaser({ source: 'src/x.ts', operation: 'releaseX', defaultDeps: () => depsOf(async () => true) });
    const waits: Promise<unknown>[] = [];
    const boom = new Error('release failed');
    release(ctxWith(waits), 7, 'h', depsOf(async () => { throw boom; }));
    await Promise.all(waits);
    expect(reported).toEqual([{ error: boom, ctx: { source: 'src/x.ts', operation: 'releaseX', context: { tenantId: 7 } } }]);
  });

  it('regression: no execution context is reported as `<operation>.waitUntil`', () => {
    const release = holdReleaser({ source: 'src/x.ts', operation: 'releaseX', defaultDeps: () => depsOf(async () => true) });
    release({} as unknown as Context<HonoEnv>, 7, 'h', depsOf(async () => true));
    expect(reported[0]?.ctx).toMatchObject({ source: 'src/x.ts', operation: 'releaseX.waitUntil' });
  });
});
