import { createDurableErrorReporter, type DurableErrorReporter } from '../../application/observability/durableErrorReporter';
import { PeerRelay, type PeerRelayOptions, type RelayPeer } from '../relay/peerRelay';
import { jsonResponse } from '../http/jsonResponse';
import { ROOM_PING, ROOM_PONG } from './roomFrames';
import { patchAttachment, readAttachment, type SocketAttachment } from './socketAttachment';

export interface HibernatingRoomConfig {
  /** Repo-relative module path of the concrete room, for the bound error reporter. */
  source: string;
  /**
   * Answer the internal `POST …/broadcast` (the REST routes' "something changed" trigger)
   * with a fan-out to every socket. Off for a room that owns its own HTTP surface.
   */
  broadcast?: boolean;
}

/** Default frame a `/broadcast` with no body sends. */
const CHANGED_FRAME = '{"type":"changed"}';

/**
 * HibernatingRoom — the ONE base every WebSocket room Durable Object stands on.
 *
 * `AgentHostRelayDO`, `SessionRoomDO`, `CeremonyRoomDO` and `GuestRoomDO` each carried
 * the same boilerplate: a raw socket accept plus per-socket listeners (which pin the object
 * in memory for as long as anyone is connected), a JSON guard, a hello frame, the
 * join/announce/broadcast dance, a 426 for a non-upgrade and a `/broadcast` handler.
 * They now differ only in their PROTOCOL.
 *
 *  - **Hibernation.** Sockets are accepted with `state.acceptWebSocket()`; frames arrive
 *    at {@link webSocketMessage} / {@link webSocketClose} / {@link webSocketError}. The
 *    runtime evicts an idle room and rebuilds it on the next frame, so nothing about a
 *    socket may live only in memory: identity rides on the socket (`serializeAttachment`)
 *    and the constructor rebuilds the {@link PeerRelay} from `state.getWebSockets()`.
 *  - **No heartbeat.** The runtime answers a client `ping` with `pong` itself
 *    (`setWebSocketAutoResponse`) without waking the room.
 *  - **One peer registry.** {@link relay} is the shared client-to-client relay; a room
 *    that never relays simply registers no peers.
 */
export abstract class HibernatingRoom implements DurableObject {
  // Required brand for the DurableObjectNamespace<T> generic constraint.
  declare readonly '__DURABLE_OBJECT_BRAND': never;

  /** Bound once here so no call site can forget the runtime override. */
  protected readonly reportError: DurableErrorReporter;
  /** The peer registry, rebuilt from the surviving sockets after a wake. */
  protected readonly relay: PeerRelay;

  constructor(
    protected readonly state: DurableObjectState,
    protected readonly env: unknown,
    private readonly config: HibernatingRoomConfig,
  ) {
    this.reportError = createDurableErrorReporter(config.source, env, state);
    this.relay = new PeerRelay(this.relayOptions());
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair(ROOM_PING, ROOM_PONG));
    this.relay.rehydrate(state.getWebSockets());
  }

  /** The relay's shape (rate limit, allow-list, stamping). Called once, from the base constructor. */
  protected relayOptions(): PeerRelayOptions {
    return {};
  }

  // ── HTTP ───────────────────────────────────────────────────────────────────

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.headers.get('Upgrade') === 'websocket') return this.onUpgrade(request, url);

    const handled = await this.handleHttp(request, url);
    if (handled) return handled;

    if (this.config.broadcast && request.method === 'POST' && url.pathname.endsWith('/broadcast')) {
      return this.handleBroadcast(request);
    }
    return new Response('Expected WebSocket upgrade', { status: 426 });
  }

  /** The room's own non-upgrade routes. Return null to fall through to `/broadcast` and the 426. */
  protected handleHttp(_request: Request, _url: URL): Promise<Response | null> {
    return Promise.resolve(null);
  }

  /** Admit (or refuse) a WebSocket upgrade. Use {@link acceptSocket} to take the socket. */
  protected abstract onUpgrade(request: Request, url: URL): Promise<Response>;

  /** The internal fan-out trigger: the request body (default `{"type":"changed"}`) goes to every socket. */
  private async handleBroadcast(request: Request): Promise<Response> {
    let frame = CHANGED_FRAME;
    try {
      const body = await request.text();
      if (body) frame = body;
    } catch (error) {
      // An unreadable body falls back to the default frame; say so rather than hide it.
      this.reportError(error, { operation: 'handleBroadcast' });
    }
    this.broadcastAll(frame);
    return new Response(null, { status: 204 });
  }

  // ── Sockets ────────────────────────────────────────────────────────────────

  /**
   * Take the server half of a new socket hibernatably. `attachment` is the socket's
   * durable identity (merged with whatever the relay adds); `tags` make it findable with
   * `state.getWebSockets(tag)` after a wake. `response` is the 101 to hand back.
   */
  protected acceptSocket(attachment: SocketAttachment = {}, tags: string[] = []): { server: WebSocket; response: Response } {
    const { 0: client, 1: server } = new WebSocketPair();
    this.state.acceptWebSocket(server, tags);
    patchAttachment(server, attachment);
    return { server, response: this.switchingProtocols(client) };
  }

  /** The upgrade answer. A seam only because a 101 cannot be constructed outside workerd. */
  protected switchingProtocols(client: WebSocket): Response {
    return new Response(null, { status: 101, webSocket: client });
  }

  /** What a socket carries (see `socketAttachment.ts`). */
  protected attachmentOf<A extends SocketAttachment = SocketAttachment>(ws: WebSocket): A {
    return readAttachment<A>(ws);
  }

  protected peerOf(ws: WebSocket): RelayPeer | null {
    return this.relay.get(ws);
  }

  /** Send `data` to every live socket the room holds (optionally only those `accepts`). */
  protected broadcastAll(data: string, accepts: (ws: WebSocket) => boolean = () => true): void {
    for (const ws of this.state.getWebSockets()) {
      if (!accepts(ws)) continue;
      try {
        ws.send(data);
      } catch (error) {
        // A socket that cannot be written to is gone; retire it like a close would.
        this.reportError(error, { operation: 'broadcastAll', level: 'warning' });
        void this.onSocketGone(ws);
      }
    }
  }

  /** Send one JSON frame to one socket; a failed send retires the socket. */
  protected sendFrame(ws: WebSocket, frame: unknown): void {
    try {
      ws.send(typeof frame === 'string' ? frame : JSON.stringify(frame));
    } catch (error) {
      this.reportError(error, { operation: 'sendFrame', level: 'warning' });
      void this.onSocketGone(ws);
    }
  }

  /** The one JSON `Response` shape, for a room's own HTTP routes. */
  protected json(body: unknown, status = 200): Response {
    return jsonResponse(body, status);
  }

  // ── Hibernation handlers (called by the runtime) ───────────────────────────

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    try {
      await this.onFrame(ws, message);
    } catch (error) {
      this.reportError(error, { operation: 'webSocketMessage' });
    }
  }

  async webSocketClose(ws: WebSocket, _code: number, _reason: string, _wasClean: boolean): Promise<void> {
    await this.retire(ws);
  }

  async webSocketError(ws: WebSocket, error: unknown): Promise<void> {
    this.reportError(error, { operation: 'webSocketError', level: 'warning' });
    await this.retire(ws);
  }

  private async retire(ws: WebSocket): Promise<void> {
    try {
      await this.onSocketGone(ws);
    } catch (error) {
      this.reportError(error, { operation: 'onSocketGone' });
    }
  }

  /** One inbound frame from `ws`. Must tolerate any content: it is the client's. */
  protected abstract onFrame(ws: WebSocket, message: string | ArrayBuffer): void | Promise<void>;

  /** The socket closed or errored. Idempotent: an error is normally followed by a close. */
  protected abstract onSocketGone(ws: WebSocket): void | Promise<void>;
}
