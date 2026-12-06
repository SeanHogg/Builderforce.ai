import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../application/observability/durableErrorReporter', () => ({
  createDurableErrorReporter: () => vi.fn(),
}));

import { AgentHostRelayDO, PRESENCE_PATH } from './AgentHostRelayDO';
import { fakeRoomState } from '../rooms/roomTestDoubles';

/** The real class, with the one thing workerd alone can build (a 101) answered as a 200. */
class TestRelay extends AgentHostRelayDO {
  protected override switchingProtocols(): Response { return new Response(null, { status: 200 }); }
}

const upgrade = (query: string, headers: Record<string, string> = {}) =>
  new Request(`https://relay/api/agent-hosts/5/upstream?${query}`, { headers: { Upgrade: 'websocket', ...headers } });

afterEach(() => { vi.unstubAllGlobals(); });

const presenceCalls = (spy: ReturnType<typeof vi.fn>) =>
  spy.mock.calls
    .filter(([url]) => String(url).endsWith(`/api/agent-hosts/5${PRESENCE_PATH}`))
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)));

describe('AgentHostRelayDO presence', () => {
  it('regression: attach writes presence once and detach writes it once, nothing in between', async () => {
    const fetchSpy = vi.fn(async (..._args: unknown[]) => new Response('{}'));
    vi.stubGlobal('fetch', fetchSpy);
    const fake = fakeRoomState();
    const relay = new TestRelay(fake.state, {});

    await relay.fetch(upgrade('role=upstream', { Authorization: 'Bearer host-key' }));
    const host = fake.accepted[0]!.ws;
    expect(presenceCalls(fetchSpy)).toEqual([{ connected: true }]);

    // Frames from the host while it stays connected never touch presence.
    await relay.webSocketMessage(host, JSON.stringify({ type: 'agent.status', ok: true }));
    await relay.webSocketMessage(host, JSON.stringify({ type: 'agent.status', ok: true }));
    expect(presenceCalls(fetchSpy)).toEqual([{ connected: true }]);

    await relay.webSocketClose(host, 1000, '', true);
    expect(presenceCalls(fetchSpy)).toEqual([{ connected: true }, { connected: false }]);
  });

  it('presence is sent as the host, with its key', async () => {
    const fetchSpy = vi.fn(async (..._args: unknown[]) => new Response('{}'));
    vi.stubGlobal('fetch', fetchSpy);
    const relay = new TestRelay(fakeRoomState().state, {});
    await relay.fetch(upgrade('role=upstream', { Authorization: 'Bearer host-key' }));
    const [, init] = fetchSpy.mock.calls.find(([url]) => String(url).endsWith(PRESENCE_PATH))!;
    expect(init).toMatchObject({ method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer host-key' }) });
  });

  it('a browser attaching or leaving writes no presence', async () => {
    const fetchSpy = vi.fn(async (..._args: unknown[]) => new Response('{}'));
    vi.stubGlobal('fetch', fetchSpy);
    const fake = fakeRoomState();
    const relay = new TestRelay(fake.state, {});
    await relay.fetch(upgrade('role=client'));
    await relay.webSocketClose(fake.accepted[0]!.ws, 1000, '', true);
    expect(presenceCalls(fetchSpy)).toEqual([]);
  });
});
