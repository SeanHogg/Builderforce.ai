import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ spans: [] as unknown[] }));

vi.mock('@cloudflare/containers', () => ({
  Container: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) { this.ctx = ctx; this.env = env; }
  },
}));
vi.mock('../../application/observability/durableErrorReporter', () => ({ createDurableErrorReporter: () => vi.fn() }));
vi.mock('../database/connection', () => ({ buildDatabase: () => ({}) }));
vi.mock('../../application/runtime/containerMinutes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/runtime/containerMinutes')>()),
  recordContainerMinutes: async (_db: unknown, _env: unknown, span: unknown) => { h.spans.push(span); return true; },
}));

import { MediaRenderContainerDO } from './MediaRenderContainerDO';
import { QaRunnerContainerDO } from './QaRunnerContainerDO';
import { StageSandboxContainerDO } from './StageSandboxContainerDO';
import { CONTAINER_PORT } from './ManagedContainerDO';

function ctxFor(name: string | undefined) {
  const store = new Map<string, unknown>();
  return {
    id: name === undefined ? undefined : { name },
    storage: {
      get: async (key: string) => store.get(key),
      put: async (key: string, value: unknown) => { store.set(key, value); },
      delete: async (key: string) => store.delete(key),
    },
  };
}

beforeEach(() => { h.spans.length = 0; vi.useFakeTimers(); vi.setSystemTime(10_000_000); });
afterEach(() => vi.useRealTimers());

describe('ManagedContainerDO — the one container base', () => {
  it('states port and internet access once; each class keeps only its own keep-warm window', () => {
    const qa = new QaRunnerContainerDO(ctxFor('qa-exec:1') as never, {} as never);
    const stage = new StageSandboxContainerDO(ctxFor('stage-sandbox:1') as never, {} as never);
    const media = new MediaRenderContainerDO(ctxFor('media-render:1') as never, {} as never);

    for (const container of [qa, stage, media]) {
      expect(container.defaultPort).toBe(CONTAINER_PORT);
      expect(container.enableInternet).toBe(true);
    }
    expect([qa.sleepAfter, stage.sleepAfter, media.sleepAfter]).toEqual(['10m', '2m', '2m']);
  });

  it('regression: a container records its running time — start in onStart, one span in onStop', async () => {
    const container = new QaRunnerContainerDO(ctxFor('qa-exec:7') as never, {} as never);

    await container.onStart();
    vi.setSystemTime(10_000_000 + 125_000);
    await container.onStop();

    expect(h.spans).toEqual([
      { kind: 'qa-runner', instance: 'qa-exec:7', startedAtMs: 10_000_000, stoppedAtMs: 10_125_000, minutes: 3 },
    ]);
  });

  it('an onStop with no recorded start records nothing', async () => {
    const container = new StageSandboxContainerDO(ctxFor('stage-sandbox:2') as never, {} as never);
    await container.onStop();
    expect(h.spans).toEqual([]);
  });

  it('answers a container error by logging it and handing it back, as every class did', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const container = new MediaRenderContainerDO(ctxFor(undefined) as never, {} as never);
    const error = new Error('oom');
    expect(await container.onError(error)).toBe(error);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
