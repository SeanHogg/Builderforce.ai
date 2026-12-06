import { CANVAS_PRESENCE_FRAME, canvasPresenceFrame } from '@builderforce/creation-canvas-contract';
import { relayIdentityFromHeaders } from '../../domain/shared/relayIdentity';
import { HibernatingRoom } from '../rooms/HibernatingRoom';
import { helloFrame } from '../rooms/roomFrames';
import type { PeerRelayOptions } from './peerRelay';

/**
 * SessionRoomDO — the WebSocket room for collaborative sessions (planning poker,
 * retrospectives, brain chats, project boards, and the Creation Canvas). One DO
 * instance per room, keyed by the caller (`poker:<id>` / `creation:<tenant>:<id>` / …).
 *
 * ── FAN-OUT (every room) ─────────────────────────────────────────────────────
 * The REST routes remain the segment-scoped source of truth (auth, validation,
 * persistence). After any mutation those routes POST `/broadcast` here and a small
 * `{"type":"changed"}` frame goes to every connected client, which then re-fetches.
 * That reuses all the existing route logic and keeps the room ignorant of the
 * domain: no domain data is persisted or interpreted here.
 *
 * ── PEER RELAY (canvas rooms only) ───────────────────────────────────────────
 * A pointer cannot ride the fan-out. Remote cursors used to arrive on the canvas's
 * 8-second `/presence` REST poll — correct, and up to eight seconds behind where
 * the collaborator actually was, with a presence-row `cursor` write on
 * every tick to pay for it.
 *
 * A connection the ROUTE marks `x-bf-relay-mode: peer` may therefore send frames
 * that are relayed to the other peers in the room. Three properties keep that from
 * re-opening what the fan-out design closed:
 *
 *  1. **Identity is the route's, not the client's.** `x-bf-relay-ref` is written by
 *     `relayToRoom` after `requireSession`, and the client's own copy of the header
 *     is stripped. A socket cannot move somebody else's cursor.
 *  2. **One frame type, one shape.** Only `canvas.presence` relays, and what goes
 *     out is `canvasPresenceFrame`'s OUTPUT — cursor, viewport, typing, the
 *     spatial body a room surface draws, a brain-run heartbeat, and the play
 *     score two walkers share on one level — not the client's input. A pointer and a walker are one
 *     question ("where is this person"), so they share one channel rather than
 *     each growing an allow-list entry that could disagree about whether
 *     somebody is still connected. A field that is not in the
 *     contract cannot cross, so the
 *     "nothing here could leak across segments" property is enforced by shape
 *     rather than by trust.
 *  3. **A per-peer rate limit.** Pointer frames arrive at pointer speed; the token
 *     bucket in {@link PeerRelay} bounds what one socket can make the room fan out.
 *
 * Rooms that never opt in behave exactly as before: a fan-out socket's frames are
 * ignored. The socket plumbing (hibernation, `/broadcast`, the 426) is
 * {@link HibernatingRoom}'s.
 */
export class SessionRoomDO extends HibernatingRoom {
  constructor(state: DurableObjectState, env: unknown) {
    super(state, env, { source: 'infrastructure/relay/SessionRoomDO.ts', broadcast: true });
  }

  /**
   * The peer half. Only sockets the route admitted as peers are registered, so a
   * poker room's relay stays empty and its `announce*` calls never fire.
   */
  protected override relayOptions(): PeerRelayOptions {
    return {
      allowFrames: [CANVAS_PRESENCE_FRAME],
      sanitize: (frame) => canvasPresenceFrame(frame),
      // Both ids are stamped: `from` attributes the SOCKET (two tabs, one person),
      // `userId` attributes the PERSON, which is what the roster is keyed by.
      stamp: (peer) => ({ type: CANVAS_PRESENCE_FRAME, from: peer.id, userId: peer.ref }),
      // A pointer at 20/s with headroom for a burst after a stall.
      framesPerSecond: 30,
      burst: 60,
      maxFrameChars: 512,
    };
  }

  protected async onUpgrade(request: Request): Promise<Response> {
    const { server, response } = this.acceptSocket();

    // The route decides whether this socket may relay; the client cannot ask.
    const identity = relayIdentityFromHeaders(request.headers);
    const peer = identity ? this.relay.add(server, { ...identity, kind: identity.kind ?? 'human' }) : null;

    // The same `connected` frame for both kinds of connection. A peer does NOT get
    // a roster here: identity and membership are the presence poll's to answer, and
    // a second answer from the relay is a second thing that can disagree with it.
    this.sendFrame(server, helloFrame({}, 'connected'));
    if (peer) this.relay.announceJoin(peer);

    return response;
  }

  /** Relay one peer frame. A refusal (malformed, disallowed, rate-limited) is silent; a fan-out socket sends nothing the room reads. */
  protected onFrame(ws: WebSocket, message: string | ArrayBuffer): void {
    const peer = this.peerOf(ws);
    if (peer) this.relay.relay(peer, typeof message === 'string' ? message : null);
  }

  protected onSocketGone(ws: WebSocket): void {
    const peer = this.relay.remove(ws);
    // A cursor must not outlive its owner: peers drop the pointer on `leave`.
    if (peer) this.relay.announceLeave(peer);
  }
}
