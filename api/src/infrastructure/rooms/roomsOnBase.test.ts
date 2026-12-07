import { describe, expect, it, vi } from 'vitest';

vi.mock('../../application/observability/durableErrorReporter', () => ({
  createDurableErrorReporter: () => vi.fn(),
}));

import { CANVAS_PRESENCE_FRAME } from '@builderforce/creation-canvas-contract';
import { signGuestToken } from '../../application/guest/guestToken';
import { CeremonyRoomDO } from '../relay/CeremonyRoomDO';
import { GuestRoomDO } from '../relay/GuestRoomDO';
import { SessionRoomDO } from '../relay/SessionRoomDO';
import { fakeRoomState, framesSentTo, type FakeRoomState } from './roomTestDoubles';

/**
 * The four rooms stand on one base: what each SAYS (its hello, its relay rules) is checked
 * here against the hibernating plumbing, including a wake in the middle of a conversation.
 * A 101 cannot be built outside workerd, so each subclass answers the upgrade with a 200.
 */

const ok200 = (): Response => new Response(null, { status: 200 });
class TestSession extends SessionRoomDO { protected override switchingProtocols(): Response { return ok200(); } }
class TestCeremony extends CeremonyRoomDO { protected override switchingProtocols(): Response { return ok200(); } }
class TestGuest extends GuestRoomDO { protected override switchingProtocols(): Response { return ok200(); } }

const peerHeaders = (ref: string, name = 'Ada') => ({
  Upgrade: 'websocket', 'x-bf-relay-mode': 'peer', 'x-bf-relay-ref': ref, 'x-bf-relay-name': name,
});
const ws = (headers: Record<string, string> = { Upgrade: 'websocket' }) => new Request('https://room/ws', { headers });
const post = (path: string, body?: unknown) =>
  new Request(`https://room${path}`, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

/** The room's sockets after an eviction: the SAME sockets and attachments, a brand-new state. */
const woken = (fake: FakeRoomState): FakeRoomState => fakeRoomState(fake.accepted.map((a) => a.ws));

describe('SessionRoomDO on the room base', () => {
  it('sends the canvas room its `connected` hello and fans /broadcast out to every socket, peer or not', async () => {
    const fake = fakeRoomState();
    const room = new TestSession(fake.state, {});
    await room.fetch(ws());
    await room.fetch(ws(peerHeaders('u1')));

    expect(framesSentTo(fake.accepted[0]!.ws)).toEqual([{ type: 'connected' }]);
    expect(await room.fetch(post('/broadcast'))).toMatchObject({ status: 204 });
    for (const { ws: socket } of fake.accepted) expect(framesSentTo(socket).at(-1)).toEqual({ type: 'changed' });
  });

  it('answers a plain request with 426', async () => {
    const room = new TestSession(fakeRoomState().state, {});
    expect((await room.fetch(new Request('https://room/'))).status).toBe(426);
  });

  it('relays a canvas presence frame between peers, ignores a fan-out socket, and announces a leave', async () => {
    const fake = fakeRoomState();
    const room = new TestSession(fake.state, {});
    await room.fetch(ws(peerHeaders('u1')));
    await room.fetch(ws(peerHeaders('u2', 'Bo')));
    await room.fetch(ws());
    const [a, b, fanout] = fake.accepted.map((x) => x.ws);

    await room.webSocketMessage(a!, JSON.stringify({ type: CANVAS_PRESENCE_FRAME, typing: true }));
    await room.webSocketMessage(fanout!, JSON.stringify({ type: CANVAS_PRESENCE_FRAME, typing: true }));
    expect(framesSentTo(b!).filter((f) => f.type === CANVAS_PRESENCE_FRAME)).toEqual([
      expect.objectContaining({ userId: 'u1', typing: true }),
    ]);

    await room.webSocketClose(a!, 1000, '', true);
    expect(framesSentTo(b!).at(-1)).toMatchObject({ type: 'presence', action: 'leave' });
  });

  it('regression: a woken room still relays between the peers it held before hibernating', async () => {
    const fake = fakeRoomState();
    const before = new TestSession(fake.state, {});
    await before.fetch(ws(peerHeaders('u1')));
    await before.fetch(ws(peerHeaders('u2', 'Bo')));
    const [a, b] = fake.accepted.map((x) => x.ws);

    const after = new TestSession(woken(fake).state, {});
    await after.webSocketMessage(a!, JSON.stringify({ type: CANVAS_PRESENCE_FRAME, typing: true }));

    expect(framesSentTo(b!).at(-1)).toMatchObject({ type: CANVAS_PRESENCE_FRAME, userId: 'u1' });
  });
});

describe('CeremonyRoomDO on the room base', () => {
  it('says hello with the peer id, drops a client-sent `changed`, and relays everything else', async () => {
    const fake = fakeRoomState();
    const room = new TestCeremony(fake.state, {});
    await room.fetch(ws());
    await room.fetch(ws());
    const [a, b] = fake.accepted.map((x) => x.ws);
    expect(framesSentTo(a!)).toEqual([{ type: 'hello', id: 'p1' }]);

    await room.webSocketMessage(a!, JSON.stringify({ type: 'changed' }));
    await room.webSocketMessage(a!, JSON.stringify({ type: 'cursor', x: 4 }));
    await room.webSocketMessage(a!, 'not json');

    expect(framesSentTo(b!).slice(1)).toEqual([{ type: 'cursor', x: 4, from: 'p1' }]);
  });

  it('regression: the identity the ROUTE asserted survives a wake, so a join still cannot claim another ref', async () => {
    const fake = fakeRoomState();
    await new TestCeremony(fake.state, {}).fetch(ws(peerHeaders('real-user', 'Ada')));
    const socket = fake.accepted[0]!.ws;

    const after = new TestCeremony(woken(fake).state, {});
    await after.webSocketMessage(socket, JSON.stringify({ type: 'join', name: 'Mallory', kind: 'host_agent', ref: 'someone-else' }));

    const roster = framesSentTo(socket).find((f) => f.type === 'roster') as { peers: Array<{ ref: string; name: string }> };
    expect(roster.peers).toEqual([expect.objectContaining({ ref: 'real-user', name: 'Ada' })]);
  });
});

describe('GuestRoomDO on the room base', () => {
  const SECRET = 'secret';

  function guestState(store: Map<string, unknown>, surviving: WebSocket[] = []) {
    const fake = fakeRoomState(surviving);
    const holder = { hydration: Promise.resolve() as Promise<unknown> };
    const state = {
      ...fake.state,
      storage: {
        get: async (key: string) => store.get(key),
        put: async (key: string, value: unknown) => { store.set(key, structuredClone(value)); },
        deleteAll: async () => { store.clear(); },
      },
      blockConcurrencyWhile: (fn: () => Promise<unknown>) => { holder.hydration = fn(); return holder.hydration; },
    } as unknown as DurableObjectState;
    return { fake, state, holder };
  }

  async function openRoom(store = new Map<string, unknown>()) {
    const { fake, state, holder } = guestState(store);
    const room = new TestGuest(state, { JWT_SECRET: SECRET });
    await holder.hydration;
    const opened = await room.fetch(post('/open', { code: 'abcdefghjkmn', visitorId: 'v1', name: 'Ada' }));
    expect(opened.status).toBe(200);
    return { fake, room, store };
  }

  const guestWs = async (visitorId: string, channel = 'chat') =>
    new Request(
      `https://room/ws?channel=${channel}&token=${await signGuestToken(visitorId, SECRET, 3600, 'abcdefghjkmn')}`,
      { headers: { Upgrade: 'websocket' } },
    );

  it('greets a member with hello (its id and name) and then the roster of its channel', async () => {
    const { fake, room } = await openRoom();
    expect((await room.fetch(await guestWs('v1'))).status).toBe(200);

    expect(framesSentTo(fake.accepted[0]!.ws)).toEqual([
      { type: 'hello', id: 'g1', self: { name: 'Ada' } },
      { type: 'roster', peers: [{ id: 'g1', name: 'Ada', kind: 'human', ref: 'g1' }] },
    ]);
  });

  it('refuses an upgrade whose token is not bound to this room', async () => {
    const { room } = await openRoom();
    const foreign = new Request(
      `https://room/ws?token=${await signGuestToken('v9', SECRET, 3600, 'other-room')}`,
      { headers: { Upgrade: 'websocket' } },
    );
    expect((await room.fetch(foreign)).status).toBe(401);
  });

  it('regression: a woken guest room keeps relaying inside the right channel', async () => {
    const { fake, room, store } = await openRoom();
    await room.fetch(await guestWs('v1', 'chat'));
    await room.fetch(await guestWs('v2', 'chat'));
    await room.fetch(await guestWs('v3', 'media'));
    const [a, b, media] = fake.accepted.map((x) => x.ws);

    const { state, holder } = guestState(store, [a!, b!, media!]);
    const after = new TestGuest(state, { JWT_SECRET: SECRET });
    await holder.hydration;
    await after.webSocketMessage(a!, JSON.stringify({ type: 'typing', busy: true }));

    expect(framesSentTo(b!).at(-1)).toMatchObject({ type: 'typing', from: 'g1' });
    expect(framesSentTo(media!).some((f) => f.type === 'typing')).toBe(false);
  });

  it('a join frame renames the peer and announces it; bad JSON is dropped', async () => {
    const { fake, room } = await openRoom();
    await room.fetch(await guestWs('v1'));
    await room.fetch(await guestWs('v2'));
    const [a, b] = fake.accepted.map((x) => x.ws);

    await room.webSocketMessage(a!, '{broken');
    await room.webSocketMessage(a!, JSON.stringify({ type: 'join', name: 'Ada L' }));

    expect(framesSentTo(b!).at(-1)).toMatchObject({ type: 'presence', action: 'join', peer: { id: 'g1', name: 'Ada L' } });
  });
});
