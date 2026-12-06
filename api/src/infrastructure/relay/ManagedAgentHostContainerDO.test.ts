import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ stopped: 0, forwarded: 0 }));

vi.mock('@cloudflare/containers', () => ({
  Container: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) { this.ctx = ctx; this.env = env; }
    async stop() { h.stopped += 1; }
    async fetch() { h.forwarded += 1; return new Response('proxied'); }
  },
}));
vi.mock('../../application/observability/durableErrorReporter', () => ({ createDurableErrorReporter: () => vi.fn() }));
vi.mock('../database/connection', () => ({ buildDatabase: () => ({}) }));

import { PREVIEW_CONTROL_STOP_PATH } from '../../application/runtime/previewSessions';
import { CONTAINER_PORT } from './ManagedContainerDO';
import { MANAGED_HOST_SLEEP_AFTER, ManagedAgentHostContainerDO } from './ManagedAgentHostContainerDO';

const make = () => new ManagedAgentHostContainerDO({ id: { name: 'managed-host:1' }, storage: {} } as never, {} as never);

describe('ManagedAgentHostContainerDO', () => {
  it('shares the managed container base and sleeps when idle', () => {
    const container = make();
    expect(container.defaultPort).toBe(CONTAINER_PORT);
    expect(container.sleepAfter).toBe(MANAGED_HOST_SLEEP_AFTER);
  });

  it('answers the deprovision stop itself and never forwards it into the container', async () => {
    const container = make();
    const res = await container.fetch(new Request(`https://agent-container${PREVIEW_CONTROL_STOP_PATH}`, { method: 'POST' }));
    expect(res.status).toBe(204);
    expect(h.stopped).toBe(1);
    expect(h.forwarded).toBe(0);
  });

  it('forwards any other request to the container', async () => {
    const container = make();
    const res = await container.fetch(new Request('https://agent-container/health'));
    expect(await res.text()).toBe('proxied');
  });
});
