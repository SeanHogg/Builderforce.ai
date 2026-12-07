import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const trigger = vi.hoisted(() => ({ triggerOperation: vi.fn(async () => undefined) }));
vi.mock('./triggerOperation', () => trigger);
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import { signalPendingWork } from './workIndicators';
import { DEFERRED_DISPATCH_KEY, triggerDeferredDispatch } from './deferredDispatchTrigger';

describe('deferred-dispatch event triggers (§3.1)', () => {
  it('the helper starts deferred-dispatch as an event', async () => {
    const env = { NEON_DATABASE_URL: 'postgres://x' } as never;
    await triggerDeferredDispatch(env);
    expect(trigger.triggerOperation).toHaveBeenCalledWith(env, undefined, DEFERRED_DISPATCH_KEY, 'event');
  });

  it('every signalPendingWork site fires it, even when the "work waiting" stamp already exists', async () => {
    trigger.triggerOperation.mockClear();
    const kv = { get: vi.fn(async () => '2026-12-07T00:00:00Z'), put: vi.fn() } as unknown as KVNamespace;
    await signalPendingWork({ AUTH_CACHE_KV: kv });
    expect(trigger.triggerOperation).toHaveBeenCalledWith(expect.anything(), undefined, 'deferred-dispatch', 'event');
  });

  it('lane entry fires it through the helper (the managed-board path does not signal pending work)', () => {
    const source = readFileSync(resolve(__dirname, '../swimlane/laneEntryTrigger.ts'), 'utf8');
    expect(source).toMatch(/import \{ triggerDeferredDispatch \} from '\.\.\/operations\/deferredDispatchTrigger'/);
    expect(source).toMatch(/triggerDeferredDispatch\(env\)/);
    // The other lane-entry path signals pending work, which fires it.
    expect(source).toMatch(/await signalPendingWork\(env\)/);
  });
});
