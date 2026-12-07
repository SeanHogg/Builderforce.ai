import { beforeEach, describe, expect, it, vi } from 'vitest';

const wake = vi.fn();
vi.mock('../agentHost/wakeManagedAgentHost', () => ({
  MANAGED_HOST_WAKE_WAIT_MS: 60_000,
  wakeManagedAgentHost: (...args: unknown[]) => wake(...args),
}));
vi.mock('./cloudAgentEngine', () => ({ recordCloudToolEvent: async () => undefined }));

const { dispatchToAgentHost } = await import('./hostDelivery');

const frame = { type: 'task.assign', executionId: 1, taskId: 2, task: { title: 't' } } as const;

function relayAnswering(statuses: number[]) {
  const fetch = vi.fn(async () => new Response('{}', { status: statuses.shift() ?? 200 }));
  const env = { AGENT_HOST_RELAY: { idFromName: (n: string) => n, get: () => ({ fetch }) } };
  return { env, fetch };
}

describe('dispatchToAgentHost wakes a sleeping managed host', () => {
  beforeEach(() => {
    // A block body: an arrow returning the mock is run by vitest as the teardown callback, re-calling a rejecting mock.
    wake.mockReset();
  });

  it('regression: a 409 to a managed host wakes it and re-delivers once it attached', async () => {
    wake.mockResolvedValue({ managed: true, woke: true, online: true });
    const { env, fetch } = relayAnswering([409, 200]);
    expect(await dispatchToAgentHost(env as never, 5, frame)).toBe(true);
    expect(wake).toHaveBeenCalledTimes(1);
    expect(wake.mock.calls[0]?.[1]).toBe(5);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('an offline unmanaged host is not re-sent (and falls back as before)', async () => {
    wake.mockResolvedValue({ managed: false, woke: false, online: false });
    const { env, fetch } = relayAnswering([409]);
    expect(await dispatchToAgentHost(env as never, 5, frame)).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('a managed host that never attaches falls back without a second send', async () => {
    wake.mockResolvedValue({ managed: true, woke: true, online: false });
    const { env, fetch } = relayAnswering([409]);
    expect(await dispatchToAgentHost(env as never, 5, frame)).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('an online host is delivered without waking anything', async () => {
    const { env } = relayAnswering([200]);
    expect(await dispatchToAgentHost(env as never, 5, frame)).toBe(true);
    expect(wake).not.toHaveBeenCalled();
  });

  it('a wake failure is reported and the dispatch falls back instead of throwing', async () => {
    wake.mockRejectedValue(new Error('db down'));
    const { env } = relayAnswering([409]);
    expect(await dispatchToAgentHost(env as never, 5, frame)).toBe(false);
  });
});
