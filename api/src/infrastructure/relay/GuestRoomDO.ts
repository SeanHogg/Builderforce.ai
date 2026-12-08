import { verifyGuestToken } from '../../application/guest/guestToken';
import { parseTypedFrame } from '../../domain/shared/json';
import { GUEST_ROOM_LIMITS } from '../../domain/tenant/guestLimits';
import { HibernatingRoom } from '../rooms/HibernatingRoom';
import { helloFrame } from '../rooms/roomFrames';
import { clean, type Channel, type RoomMeta } from './guestRoomModel';
import { guestRoomRelayFrame } from './guestRoomRelayFrame';
import { handleGuestRoomHttp } from './guestRoomRoutes';
import { GuestRoomStore } from './guestRoomStore';
import type { PeerRelayOptions, RelayPeer } from './peerRelay';

export { guestRoomRelayFrame } from './guestRoomRelayFrame';

/**
 * GuestRoomDO — a SHARED, invitable free session for LOGGED-OUT visitors.
 *
 * A solo guest chat is metered per visitorId and lives in their browser's
 * localStorage (see GuestChatService + guestRuntime). A guest ROOM is the
 * multi-person version of the same thing: one visitor opens a room, shares the
 * link, and everyone who joins talks to the same Brain, sees the same transcript,
 * and can turn on their camera to meet each other. One DO instance per room,
 * keyed `guestroom:<code>`.
 *
 * The DO owns three things no client can be trusted with:
 *
 *  1. THE COMBINED TURN ALLOWANCE. The room gets exactly the same daily turn
 *     budget a single guest gets (`GUEST_CHAT_LIMITS.messagesDailyLimit`) and the
 *     whole room spends it together — inviting people never multiplies anonymous
 *     LLM spend. Reservation is serialized here because a Durable Object is the
 *     only place two simultaneous sends can be ordered against one counter.
 *  2. THE SHARED TRANSCRIPT. Bounded (last `maxMessages`, each truncated), memory
 *     + storage backed, so a late joiner sees the conversation so far.
 *  3. THE RELAY. Every participant holds a WebSocket, on one of two channels:
 *     `chat` (presence + "someone is asking Brain" + transcript invalidation) and
 *     `media` (WebRTC offers/answers/ICE for the camera meeting). Frames relay
 *     only within their own channel, so signaling never lands in the chat UI.
 *
 * Auth: a socket must present a guest token whose signed `rid` equals this room's
 * code — the room code in the URL alone is not enough to be relayed, and internal
 * HTTP calls (from the gateway, which has already verified the token) pass the
 * visitorId directly.
 *
 * Rooms self-expire `ttlMinutes` after creation; an expired room answers 410 and
 * wipes its storage, so nothing anonymous lingers.
 *
 * The persisted state is {@link GuestRoomStore}; the internal HTTP routes are
 * guestRoomRoutes.ts; this class is the sockets and the relay.
 *
 * Frame protocol (JSON, `type` discriminator) — mirrors CeremonyRoomDO:
 *  - server→client on connect: `{type:'hello', id, self:{visitorId,name}}` then `{type:'roster', peers:[…]}`
 *  - client→server `{type:'join', name}` → relayed as `{type:'presence', action:'join', peer:{…}}`
 *  - client→server anything else → relayed verbatim to the SAME channel, stamped `from:<peerId>` —
 *    except `canvas.presence`, which relays only as the contract's sanitized shape with a
 *    ROOM-stamped `userId` (see {@link guestRoomRelayFrame})
 *  - server→chat channel `{type:'changed'}` when the transcript changed (clients refetch)
 *  - server→chat channel `{type:'turns', used, remaining, limit}` after a turn is charged
 *  - on disconnect: `{type:'presence', action:'leave', peer:{id}}`
 */

/**
 * A connected socket. The registry, roster, rate limit and channel-scoped fan-out
 * are {@link PeerRelay}'s — shared with the ceremony and canvas rooms — so what is
 * guest-specific is only the mapping: `ref` holds the VISITOR id (which is how the
 * persisted participant roster is keyed) while the roster projection publishes the
 * socket id, matching the ceremony/meeting contract `useMediaRoom` reads.
 */
type Peer = RelayPeer;

export class GuestRoomDO extends HibernatingRoom {
  /**
   * Sockets, their channels and the fan-out. `ref` carries the visitorId; the
   * roster still publishes the SOCKET id as `ref` so the shared media hook
   * (`useMediaRoom`) attributes tiles without a guest-specific branch, and a
   * visitor id never reaches another visitor's browser.
   */
  protected override relayOptions(): PeerRelayOptions {
    return {
      idPrefix: 'g',
      // Open frame set: guest rooms carry typing/busy hints AND the WebRTC
      // offer/answer/ICE traffic of the camera meeting. Rate-limited, not unbounded.
      framesPerSecond: 40,
      burst: 80,
      // Big enough for a full WebRTC SDP — see CeremonyRoomDO for why this is not 4KB.
      maxFrameChars: 65_536,
      // A shared canvas's pointers, typing and Brain runs ride this room too; their one
      // frame type is shaped and attributed by the room, never by the sender.
      sanitize: (frame, peer) => guestRoomRelayFrame(
        frame,
        peer.channel,
        this.store.participants.find((p) => p.visitorId === peer.ref) ?? null,
      ),
      stamp: (peer) => ({ from: peer.id, name: peer.name }),
      publicPeer: (peer) => ({ id: peer.id, name: peer.name, kind: 'human', ref: peer.id }),
    };
  }

  private readonly store: GuestRoomStore;

  constructor(state: DurableObjectState, env: { JWT_SECRET?: string }) {
    super(state, env, { source: 'infrastructure/relay/GuestRoomDO.ts' });
    this.store = new GuestRoomStore(this.state.storage);
    this.state.blockConcurrencyWhile(() => this.store.hydrate());
  }

  // ── Lifetime ───────────────────────────────────────────────────────────────

  /** The live room, or null when it was never opened / has expired (storage wiped). */
  private async live(): Promise<RoomMeta | null> {
    const meta = this.store.meta;
    if (!meta) return null;
    if (!this.store.isExpired(meta)) return meta;
    await this.wipe();
    return null;
  }

  private async wipe(): Promise<void> {
    await this.store.wipe((error) => {
      this.reportError(error, { operation: 'wipe' });
    });
    for (const peer of this.relay.list()) {
      try {
        peer.ws.close(1000, 'room expired');
      } catch (error) {
        // The socket was already torn down by the client — the room is closing
        // either way, so this is nothing to recover from, only to record.
        this.reportError(error, { operation: 'wipe' });
      }
    }
    this.relay.clear();
  }

  // ── HTTP ───────────────────────────────────────────────────────────────────

  protected async handleHttp(request: Request, url: URL): Promise<Response> {
    const path = url.pathname.replace(/^.*?(\/[^/]*)$/, '$1');
    return handleGuestRoomHttp(path, request, {
      store: this.store,
      live: () => this.live(),
      broadcast: (channel, data, except) => this.broadcast(channel, data, except),
      broadcastRoster: () => this.broadcastRoster(),
    });
  }

  // ── Relay ──────────────────────────────────────────────────────────────────

  protected async onUpgrade(_request: Request, url: URL): Promise<Response> {
    const meta = await this.live();
    if (!meta) return new Response('Room is closed', { status: 410 });

    // The signed `rid` is the membership proof — a room code pasted into the URL
    // without a token bound to it gets nothing.
    const token = url.searchParams.get('token') ?? '';
    const identity = await verifyGuestToken(token, (this.env as { JWT_SECRET?: string }).JWT_SECRET ?? '');
    if (!identity || identity.roomCode !== meta.code) return new Response('Not a member of this room', { status: 401 });

    if (this.relay.size >= GUEST_ROOM_LIMITS.maxSockets) return new Response('Room is full', { status: 409 });
    const channel: Channel = url.searchParams.get('channel') === 'media' ? 'media' : 'chat';
    const known = this.store.participants.find((p) => p.visitorId === identity.visitorId);

    const { server, response } = this.acceptSocket();
    const peer = this.relay.add(server, {
      channel,
      ref: identity.visitorId,
      kind: 'human',
      name: known?.name ?? 'Guest',
    });

    this.send(peer, helloFrame({ id: peer.id, self: { name: peer.name } }));
    this.send(peer, { type: 'roster', peers: this.relay.roster(channel) });
    this.relay.announceJoin(peer);

    return response;
  }

  protected onFrame(ws: WebSocket, message: string | ArrayBuffer): void {
    const peer = this.peerOf(ws);
    const msg = parseTypedFrame(message);
    if (!peer || !msg || typeof message !== 'string') return;

    if (msg.type === 'join') {
      const name = clean(msg.name, 40);
      if (name) {
        this.relay.identify(peer, { name });
        // Keep the persisted roster in step so a late joiner sees real names.
        const known = this.store.participants.find((p) => p.visitorId === peer.ref);
        if (known && known.name !== name) {
          known.name = name;
          void this.store.saveParticipants().catch((error) => {
            this.reportError(error, { operation: 'onMessage' });
          });
        }
      }
      this.send(peer, { type: 'roster', peers: this.relay.roster(peer.channel) });
      this.relay.announceJoin(peer);
      return;
    }

    // Everything else (typing, busy, rtc-offer/answer/ice, m-state, …) relays
    // verbatim to the OTHER peers ON THE SAME CHANNEL, stamped with the sender.
    this.relay.relay(peer, message);
  }

  protected onSocketGone(ws: WebSocket): void {
    const peer = this.relay.remove(ws);
    if (peer) this.relay.announceLeave(peer);
  }

  private send(peer: Peer, frame: unknown): void {
    this.relay.send(peer, frame);
  }

  /** Send `data` to every peer on `channel` (null `except` = all of them). */
  private broadcast(channel: Channel, data: string, except: WebSocket | null): void {
    this.relay.broadcast(data, { channel, except });
  }

  /** Someone joined/left via HTTP — refresh both channels' participant lists. */
  private broadcastRoster(): void {
    const frame = JSON.stringify({
      type: 'participants',
      participants: this.store.participants.map((p) => ({ name: p.name, isHost: p.visitorId === this.store.meta?.hostVisitorId, joinedAt: p.joinedAt })),
    });
    this.broadcast('chat', frame, null);
    this.broadcast('media', frame, null);
  }
}
