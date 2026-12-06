import { describe, expect, it } from 'vitest';
import { PeerRelay } from './peerRelay';
import { fakeSocket, framesSentTo } from '../rooms/roomTestDoubles';

/**
 * A hibernated room wakes with an empty peer Map and its sockets intact. The relay writes
 * each peer onto its socket's attachment and rebuilds from them, or a woken room fans out to
 * nobody and never announces anyone leaving.
 */
describe('PeerRelay attachments and rehydrate', () => {
  it('writes the peer onto the socket when it is added and again when it identifies', () => {
    const relay = new PeerRelay({ idPrefix: 'c' });
    const sock = fakeSocket();
    const peer = relay.add(sock.ws, { channel: 'chat' });

    expect(sock.attachment()).toMatchObject({ peer: { id: 'c1', channel: 'chat', name: '', fixedIdentity: false } });

    relay.identify(peer, { name: 'Ada', ref: 'u1', kind: 'human' });
    expect(sock.attachment()).toMatchObject({ peer: { id: 'c1', name: 'Ada', ref: 'u1', kind: 'human' } });
  });

  it('keeps what a room stored beside the peer (the write is a merge)', () => {
    const relay = new PeerRelay();
    const sock = fakeSocket({ asserted: { ref: 'u1' } });
    relay.add(sock.ws);
    expect(sock.attachment()).toMatchObject({ asserted: { ref: 'u1' }, peer: { id: 'p1' } });
  });

  it('rebuilds the peers of a woken room and keeps new ids clear of restored ones', () => {
    const before = new PeerRelay({ idPrefix: 'g' });
    const a = fakeSocket();
    const b = fakeSocket();
    before.add(a.ws, { channel: 'chat', ref: 'v1', name: 'Ada' });
    before.add(b.ws, { channel: 'media', ref: 'v2', name: 'Bo' });

    // The room is evicted: a new instance sees only the sockets and their attachments.
    const after = new PeerRelay({ idPrefix: 'g' });
    const restored = after.rehydrate([a.ws, b.ws]);

    expect(restored.map((p) => [p.id, p.name, p.channel, p.ref])).toEqual([
      ['g1', 'Ada', 'chat', 'v1'],
      ['g2', 'Bo', 'media', 'v2'],
    ]);
    expect(after.add(fakeSocket().ws).id).toBe('g3');
  });

  it('a restored peer receives broadcasts and can relay frames again', () => {
    const before = new PeerRelay();
    const a = fakeSocket();
    const b = fakeSocket();
    before.add(a.ws);
    before.add(b.ws);

    const after = new PeerRelay();
    after.rehydrate([a.ws, b.ws]);
    const sender = after.get(a.ws)!;

    expect(after.relay(sender, JSON.stringify({ type: 'cursor', x: 3 }))).toBe(true);
    expect(framesSentTo(b.ws)).toEqual([{ type: 'cursor', x: 3, from: sender.id }]);
    expect(framesSentTo(a.ws)).toEqual([]);
  });

  it('skips a socket with no peer snapshot (an upstream link, a fan-out-only socket)', () => {
    const relay = new PeerRelay();
    expect(relay.rehydrate([fakeSocket().ws, fakeSocket({ role: 'upstream' }).ws])).toEqual([]);
    expect(relay.size).toBe(0);
  });
});
