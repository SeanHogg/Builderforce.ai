import { describe, expect, it, vi } from 'vitest';

vi.mock('../../application/observability/durableErrorReporter', () => ({
  createDurableErrorReporter: () => vi.fn(),
}));

import { HibernatingRoom } from './HibernatingRoom';
import { framesSentTo, fakeRoomState, fakeSocket } from './roomTestDoubles';
import { helloFrame, ROOM_PING, ROOM_PONG } from './roomFrames';
import { parseTypedFrame } from '../../domain/shared/json';

/**
 * The room base is exercised through a minimal subclass: what it does with the socket
 * lifecycle is the base's, what it says is the subclass's.
 */
class TestRoom extends HibernatingRoom {
  readonly frames: Array<{ ws: WebSocket; message: string | ArrayBuffer }> = [];
  readonly gone: WebSocket[] = [];

  constructor(state: DurableObjectState, broadcast = true) {
    super(state, {}, { source: 'infrastructure/rooms/HibernatingRoom.test.ts', broadcast });
  }

  protected async onUpgrade(): Promise<Response> {
    const { server, response } = this.acceptSocket({ role: 'member' }, ['member']);
    const peer = this.relay.add(server, { name: 'Ada', ref: 'u1' });
    this.sendFrame(server, helloFrame({ id: peer.id }));
    return response;
  }

  protected onFrame(ws: WebSocket, message: string | ArrayBuffer): void {
    this.frames.push({ ws, message });
  }

  protected onSocketGone(ws: WebSocket): void {
    this.gone.push(ws);
    this.relay.remove(ws);
  }

  /** A 101 cannot be built outside workerd. */
  protected override switchingProtocols(): Response {
    return new Response(null, { status: 200 });
  }

  peers() { return this.relay.list(); }
  attachment(ws: WebSocket) { return this.attachmentOf(ws); }
}

const upgrade = () => new Request('https://room/ws', { headers: { Upgrade: 'websocket' } });
const post = (path: string, body?: string) => new Request(`https://room${path}`, { method: 'POST', body });

describe('HibernatingRoom', () => {
  it('accepts a socket hibernatably, tags it, stores its identity and sends one hello frame', async () => {
    const { state, accepted } = fakeRoomState();
    const room = new TestRoom(state);

    const res = await room.fetch(upgrade());

    expect(res.status).toBe(200);
    expect(accepted).toHaveLength(1);
    const { ws, tags } = accepted[0]!;
    expect(tags).toEqual(['member']);
    expect(room.attachment(ws)).toMatchObject({ role: 'member', peer: { name: 'Ada', ref: 'u1' } });
    expect(framesSentTo(ws)).toEqual([{ type: 'hello', id: room.peers()[0]!.id }]);
  });

  it('answers a client ping from the runtime, without waking the room (setWebSocketAutoResponse)', () => {
    const fake = fakeRoomState();
    new TestRoom(fake.state);
    expect(fake.autoResponse).toEqual({ request: ROOM_PING, response: ROOM_PONG });
  });

  it('answers a request that is not an upgrade with 426, and handles /broadcast only when the room enables it', async () => {
    const withBroadcast = new TestRoom(fakeRoomState().state, true);
    expect((await withBroadcast.fetch(new Request('https://room/x'))).status).toBe(426);

    const without = new TestRoom(fakeRoomState().state, false);
    expect((await without.fetch(post('/broadcast'))).status).toBe(426);
  });

  it('/broadcast fans the body (default {"type":"changed"}) out to every socket the room holds', async () => {
    const a = fakeSocket();
    const b = fakeSocket();
    const room = new TestRoom(fakeRoomState([a.ws, b.ws]).state);

    expect((await room.fetch(post('/broadcast'))).status).toBe(204);
    expect((await room.fetch(post('/broadcast', '{"type":"custom","n":1}'))).status).toBe(204);

    for (const sock of [a, b]) {
      expect(framesSentTo(sock.ws)).toEqual([{ type: 'changed' }, { type: 'custom', n: 1 }]);
    }
  });

  it('delivers a frame to onFrame and routes close and error to onSocketGone', async () => {
    const sock = fakeSocket();
    const room = new TestRoom(fakeRoomState([sock.ws]).state);

    await room.webSocketMessage(sock.ws, 'hello there');
    await room.webSocketClose(sock.ws, 1000, '', true);
    await room.webSocketError(sock.ws, new Error('boom'));

    expect(room.frames).toEqual([{ ws: sock.ws, message: 'hello there' }]);
    expect(room.gone).toEqual([sock.ws, sock.ws]);
  });

  it('regression: a throwing frame handler is reported, never thrown into the runtime', async () => {
    const sock = fakeSocket();
    class Throwing extends TestRoom {
      protected override onFrame(): void { throw new Error('bad frame'); }
    }
    const room = new Throwing(fakeRoomState([sock.ws]).state);
    await expect(room.webSocketMessage(sock.ws, '{}')).resolves.toBeUndefined();
  });

  it('regression: bad JSON from a client is dropped by the one frame guard instead of throwing', () => {
    expect(parseTypedFrame('{not json')).toBeNull();
    expect(parseTypedFrame('[1,2]')).toBeNull();
    expect(parseTypedFrame('{"no":"type"}')).toBeNull();
    expect(parseTypedFrame(new ArrayBuffer(4))).toBeNull();
    expect(parseTypedFrame('{"type":"cursor","x":1}')).toEqual({ type: 'cursor', x: 1 });
  });

  it('regression: after a wake the peer registry is rebuilt from the surviving sockets (attachment rehydrate)', () => {
    const survivor = fakeSocket({
      role: 'member',
      peer: { id: 'p7', name: 'Ada', kind: 'human', ref: 'u1', channel: 'default', fixedIdentity: true },
    });
    const room = new TestRoom(fakeRoomState([survivor.ws]).state);

    const [peer] = room.peers();
    expect(peer).toMatchObject({ id: 'p7', name: 'Ada', ref: 'u1', fixedIdentity: true });
    expect(peer!.ws).toBe(survivor.ws);
  });

  it('a send to a dead socket retires it instead of failing the broadcast', async () => {
    const dead = fakeSocket();
    (dead.ws as unknown as { send: () => void }).send = () => { throw new Error('closed'); };
    const live = fakeSocket();
    const room = new TestRoom(fakeRoomState([dead.ws, live.ws]).state);

    await room.fetch(post('/broadcast'));

    expect(room.gone).toEqual([dead.ws]);
    expect(framesSentTo(live.ws)).toEqual([{ type: 'changed' }]);
  });
});
