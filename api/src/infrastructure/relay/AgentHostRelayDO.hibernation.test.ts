import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../application/observability/durableErrorReporter', () => ({
  createDurableErrorReporter: () => vi.fn(),
}));

import { AgentHostRelayDO } from './AgentHostRelayDO';
import { fakeRoomState, fakeSocket, framesSentTo } from '../rooms/roomTestDoubles';

/**
 * The relay is a hibernating room: no heartbeat timer keeps it resident, and a wake rebuilds
 * the upstream link, its identity and the browser peers from the sockets themselves.
 */

/** The real class, with the one thing workerd alone can build (a 101) answered as a 200. */
class TestRelay extends AgentHostRelayDO {
  protected override switchingProtocols(): Response { return new Response(null, { status: 200 }); }
}

const UPSTREAM_IDENTITY = { agentHostId: 5, apiKey: 'host-key', gates: '2' };
const upgrade = (query: string, headers: Record<string, string> = {}) =>
  new Request(`https://relay/api/agent-hosts/5/upstream?${query}`, { headers: { Upgrade: 'websocket', ...headers } });
const post = (path: string, body: unknown) =>
  new Request(`https://relay${path}`, { method: 'POST', body: JSON.stringify(body) });

// The relay reports presence to the API on attach; no test here may reach the network.
beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => new Response('{}'))); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('AgentHostRelayDO hibernation', () => {
  it('regression: connecting a host starts no heartbeat timer (a setInterval kept the object resident)', async () => {
    vi.useFakeTimers();
    const fake = fakeRoomState();
    const relay = new TestRelay(fake.state, {});

    await relay.fetch(upgrade('role=upstream&gates=2', { Authorization: 'Bearer host-key' }));
    await relay.fetch(upgrade('role=client'));

    expect(vi.getTimerCount()).toBe(0);
  });

  it('accepts the upstream link tagged `upstream`, with the host identity on the socket', async () => {
    const fake = fakeRoomState();
    const relay = new TestRelay(fake.state, {});

    await relay.fetch(upgrade('role=upstream&gates=2', { Authorization: 'Bearer host-key' }));

    const { ws, tags } = fake.accepted[0]!;
    expect(tags).toEqual(['upstream']);
    expect((ws as unknown as { deserializeAttachment(): unknown }).deserializeAttachment()).toEqual(UPSTREAM_IDENTITY);
    expect(framesSentTo(ws)).toEqual([{ type: 'relay_connected' }]);
  });

  it('regression: after a wake the upstream link and its identity are read back off the socket', async () => {
    const upstream = fakeSocket(UPSTREAM_IDENTITY);
    const client = fakeSocket({ peer: { id: 'c1', name: '', kind: '', ref: '', channel: 'default', fixedIdentity: false } });
    const fake = fakeRoomState([client.ws]);
    fake.accepted.push({ ws: upstream.ws, tags: ['upstream'] });
    const relay = new TestRelay(fake.state, {});

    // The woken room delivers a control frame to the surviving host...
    const res = await relay.fetch(post('/execution-cancel', { executionId: 9 }));
    expect(res.status).toBe(200);
    expect(framesSentTo(upstream.ws)).toEqual([{ type: 'execution.cancel', executionId: 9 }]);

    // ...broadcasts the host's frames to the surviving browser...
    await relay.webSocketMessage(upstream.ws, JSON.stringify({ type: 'agent.status', ok: true }));
    expect(framesSentTo(client.ws)).toContainEqual({ type: 'agent.status', ok: true });

    // ...forwards that browser's frames to the host...
    await relay.webSocketMessage(client.ws, JSON.stringify({ type: 'ping.app' }));
    expect(framesSentTo(upstream.ws)).toContainEqual({ type: 'ping.app' });

    // ...and, knowing who the host is, can still write back to the API as it.
    const fetchSpy = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetchSpy);
    await relay.webSocketMessage(upstream.ws, JSON.stringify({ type: 'channel.status', platform: 'slack', name: 'ops', status: 'connected' }));
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.builderforce.ai/api/agent-hosts/5/channel-status',
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer host-key' }) }),
    );
  });

  it('a browser that talks while no host is connected is told so, and the host dropping is broadcast', async () => {
    const fake = fakeRoomState();
    const relay = new TestRelay(fake.state, {});
    await relay.fetch(upgrade('role=client'));
    const client = fake.accepted[0]!.ws;
    expect(framesSentTo(client)).toEqual([{ type: 'agent_host_offline' }]);

    await relay.webSocketMessage(client, JSON.stringify({ type: 'chat', message: 'hi' }));
    expect(framesSentTo(client).filter((f) => f.type === 'agent_host_offline')).toHaveLength(2);

    await relay.fetch(upgrade('role=upstream'));
    const host = fake.accepted[1]!.ws;
    expect(framesSentTo(client).at(-1)).toEqual({ type: 'agent_host_online' });

    await relay.webSocketClose(host, 1000, '', true);
    expect(framesSentTo(client).at(-1)).toEqual({ type: 'agent_host_offline' });
  });

  it('regression: unreadable JSON on a control route answers the shared invalid_json 400', async () => {
    const relay = new TestRelay(fakeRoomState().state, {});
    for (const path of ['/dispatch', '/execution-message', '/execution-cancel', '/host-egress']) {
      const res = await relay.fetch(new Request(`https://relay${path}`, { method: 'POST', body: '{nope' }));
      expect(res.status, path).toBe(400);
      expect(await res.json(), path).toEqual({ ok: false, error: 'invalid_json' });
    }
  });
});
