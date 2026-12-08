/**
 * AgentHostRelayDO — Cloudflare Durable Object that acts as a WebSocket relay
 * between a BuilderForce Agents instance (upstream) and one or more browser clients.
 *
 * One DO instance per registered agentHost (keyed by agentHost id). The socket plumbing
 * (hibernation, attachments, the 426, JSON helpers) is {@link HibernatingRoom}'s; this class
 * is the relay's own protocol.
 *
 * Lifecycle:
 *   1. BuilderForce Agents connects to /api/agent-hosts/:id/upstream (agentHost API key auth)
 *      → stored as upstreamSocket, tagged `upstream`, its identity kept on the socket attachment
 *   2. Browser clients connect to /api/agent-hosts/:id/ws (tenant JWT auth)
 *      → registered as a broadcast peer on the shared PeerRelay
 *   3. Messages from BuilderForce Agents → broadcast to all clients
 *   4. Messages from any client → forwarded to upstreamSocket
 *      (acp.message frames pass through unchanged both ways: client frames go upstream,
 *      upstream frames are broadcast, and each browser filters by its own channelId)
 *   5. When BuilderForce Agents disconnects → send { type:"agent_host_offline" } to clients
 *
 * Hibernation: the room is evicted while idle and rebuilt on the next frame. The upstream
 * socket, its host identity and the browser peers are rebuilt from the surviving sockets
 * (tag + attachment). The chat/log replay buffers are a warm cache and are NOT rebuilt:
 * Postgres (below) is the record, and a browser that connects after a wake reads history
 * from the API. No server heartbeat runs; the runtime answers a client `ping` itself.
 *
 * Where the pieces live: the replay cache (last 100 messages / 200 log lines) is
 * hostChatBuffer.ts; complete chat messages and the observability frames (usage.snapshot,
 * tool.audit, file.change, remote.result) are routed by persistUpstreamFrame.ts, batched
 * per kind by hostPersistQueue.ts; the request/response egress is hostEgress.ts.
 */

import { parseJsonFrame, readJsonBody } from '../../domain/shared/json';
import { buildExecutionMessageFrame, buildExecutionCancelFrame } from './executionMessage';
import { validateDispatchFrame } from './dispatchFrame';
import { lowerFrameGates } from '@builderforce/agent-tools/gate-lowering';
import type { PeerRelayOptions } from './peerRelay';
import { createHostPersistQueue, type HostPersistQueue } from './hostPersistQueue';
import { createHostApiClient, type HostApiClient } from './hostApiClient';
import { classifyUpstreamFrame } from './upstreamFrames';
import { HostEgressBroker } from './hostEgress';
import { readUpstreamIdentity, type UpstreamAttachment } from './upstreamIdentity';
import { HostChatBuffer, logFrame } from './hostChatBuffer';
import { persistUpstreamFrame } from './persistUpstreamFrame';
import { HibernatingRoom } from '../rooms/HibernatingRoom';
import { invalidJsonResponse } from '../http/jsonResponse';
import { patchAttachment } from '../rooms/socketAttachment';

/** Tag the upstream socket is accepted under, so a wake can find it again. */
const UPSTREAM_TAG = 'upstream';

/** One `POST` route that puts a frame on the upstream wire: how to build it, and what to do once it is sent. */
type FrameBuild =
  | { ok: true; frame: unknown; onSent?: () => void }
  | { ok: false; error: string };

/** The API route the relay reports presence to (application/agentHost/agentHostPresence). */
export const PRESENCE_PATH = '/presence';

/*
 * Presence (`agent_hosts.connected` + `last_seen_at`) is written from here, exactly twice
 * per connection: once on attach and once on detach ({@link PRESENCE_PATH}). This DO holds
 * the socket, so it is the one party that knows. Nothing refreshes the row while the host
 * stays connected: the host's HTTP heartbeat (agent-runtime RelayHeartbeat) only reports a
 * changed capability / machine profile, and the relay does not ping the host, so
 * hibernation lets the object sleep between frames.
 */

export class AgentHostRelayDO extends HibernatingRoom {
  private upstreamSocket: WebSocket | null = null;

  // --- Chat persistence state (in-memory warm cache; rebuilt empty after a wake) ---
  private agentHostId: number | null = null;
  private agentHostApiKey: string | null = null;
  /** The `gates` wire level the connected host declared on its upstream link; absent for an older host. */
  private hostGatesLevel: string | null = null;
  /** Warm replay cache: recent chat messages and log lines (see hostChatBuffer.ts). */
  private readonly chat = new HostChatBuffer();
  /** In-flight relayed HTTP calls (see hostEgress.ts). */
  private readonly egress = new HostEgressBroker();

  /** Frames bound for Postgres, batched per kind (see hostPersistQueue.ts). */
  private readonly persistQueue: HostPersistQueue;
  /** The relay's one way back into the API (see hostApiClient.ts). */
  private readonly api: HostApiClient;

  constructor(state: DurableObjectState, env: unknown) {
    super(state, env, { source: 'infrastructure/relay/AgentHostRelayDO.ts' });
    this.api = createHostApiClient({
      env,
      identity: () => (this.agentHostId && this.agentHostApiKey ? { agentHostId: this.agentHostId, apiKey: this.agentHostApiKey } : null),
      reportError: this.reportError,
    });
    this.persistQueue = createHostPersistQueue({
      post: (suffix, body) => this.api.call(suffix, body, 'persistBatch'),
      onError: (error) => this.reportError(error, { operation: 'persistBatch' }),
    });
    this.restoreUpstream();
  }

  /** Browser sessions, fanned out through the shared peer relay. Broadcast-only:
   *  a client frame goes UPSTREAM to the host (never client-to-client), so the relay's
   *  frame allow-list and rate limit (which apply to `relay()`) are not engaged. */
  protected override relayOptions(): PeerRelayOptions {
    return { idPrefix: 'c' };
  }

  /** After a wake the upstream socket (and who it is) is read back off the socket itself. */
  private restoreUpstream(): void {
    const upstream = this.state.getWebSockets(UPSTREAM_TAG).at(-1);
    if (!upstream) return;
    const saved = this.attachmentOf<UpstreamAttachment>(upstream);
    this.upstreamSocket = upstream;
    this.agentHostId = saved.agentHostId ?? null;
    this.agentHostApiKey = saved.apiKey ?? null;
    this.hostGatesLevel = saved.gates ?? null;
  }

  // ---------------------------------------------------------------------------
  // HTTP (internal routes, called by the Worker)
  // ---------------------------------------------------------------------------

  protected async handleHttp(request: Request, url: URL): Promise<Response | null> {
    if (request.method !== 'POST') return null;
    const path = url.pathname;

    if (path.endsWith('/dispatch')) {
      return this.sendFrameRoute(request, (payload) => {
        const checked = validateDispatchFrame(payload);
        // Class (`sideEffect`) gates inside the frame are spelled out per tool for a host that has not declared it reads them.
        return checked.ok ? { ok: true, frame: lowerFrameGates(payload, this.hostGatesLevel) } : { ok: false, error: checked.error };
      });
    }

    // Steering: forward a user follow-up to a running execution as the next
    // turn for the live agent session. Mirrors /dispatch but wraps the body in
    // an `execution.message` frame and echoes it to browser clients.
    if (path.endsWith('/execution-message')) {
      return this.sendFrameRoute(request, (payload) => {
        const built = buildExecutionMessageFrame(payload);
        if (!built.ok) return { ok: false, error: built.error };
        return {
          ok: true,
          frame: built.frame,
          // Echo to browser clients so the chat thread shows the steering message.
          onSent: () => this.relay.broadcast(JSON.stringify({ type: 'chat.message', role: 'user', text: built.frame.text, ephemeral: true })),
        };
      });
    }

    // Egress: run ONE outbound HTTP call from the connected host's machine and
    // return its response. This is what makes a provider that refuses our cloud
    // egress (Kimi Code's edge 403s the Cloudflare Workers ASN before reading the
    // key) reachable at all — the call is made by the tenant's own runtime, which
    // is the personal interactive client such a subscription is licensed for.
    // Unlike every other route here this one AWAITS a reply, so it correlates.
    if (path.endsWith('/host-egress')) {
      const payload = await readJsonBody<Record<string, unknown>>(request);
      return payload === null ? invalidJsonResponse() : this.relayEgress(payload);
    }

    // Cancel: forward an `execution.cancel` frame upstream so the host aborts
    // the in-flight run. Mirrors /execution-message.
    if (path.endsWith('/execution-cancel')) {
      return this.sendFrameRoute(request, (payload) => ({ ok: true, frame: buildExecutionCancelFrame(payload) }));
    }

    return null;
  }

  /** The shared shape of the routes that put one frame on the upstream wire. */
  private async sendFrameRoute(request: Request, build: (payload: unknown) => FrameBuild): Promise<Response> {
    const payload = await readJsonBody(request);
    if (payload === null) return invalidJsonResponse();
    const built = build(payload);
    if (!built.ok) return this.json({ ok: false, error: built.error }, 400);
    if (!this.sendUpstream(built.frame)) return this.json({ ok: false, delivered: false, error: 'agent_host_offline' }, 409);
    built.onSent?.();
    return this.json({ ok: true, delivered: true }, 200);
  }

  // ---------------------------------------------------------------------------
  // WebSocket upgrade and frames
  // ---------------------------------------------------------------------------

  protected async onUpgrade(request: Request, url: URL): Promise<Response> {
    if (url.searchParams.get('role') === 'upstream') {
      const { server, response } = this.acceptSocket({}, [UPSTREAM_TAG]);
      this.extractAgentHostMeta(url, request, server);
      this.attachUpstream(server);
      return response;
    }
    const { server, response } = this.acceptSocket();
    this.attachClient(server);
    return response;
  }

  /** One frame from the host (upstream) or from a browser (client). */
  protected onFrame(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message !== 'string') return;
    if (ws === this.upstreamSocket) this.onUpstreamFrame(message);
    else this.onClientFrame(ws, message);
  }

  protected onSocketGone(ws: WebSocket): void {
    if (ws !== this.upstreamSocket) {
      this.relay.remove(ws);
      return;
    }
    this.upstreamSocket = null;
    // Presence: the matching ONE write for the detach.
    void this.api.call(PRESENCE_PATH, { connected: false }, 'presenceDetach');
    // Nothing will ever answer these now — release them instead of making every
    // caller wait out the full egress ceiling.
    this.egress.failAll();
    // The host is gone, so nothing more joins the pending batches: send them now
    // rather than on their wait timers.
    void this.persistQueue.flush();
    // Notify all clients that the agentHost went offline
    this.relay.broadcast(JSON.stringify({ type: 'agent_host_offline' }));
  }

  // ---------------------------------------------------------------------------
  // Upstream (BuilderForce Agents instance)
  // ---------------------------------------------------------------------------

  /** Adopt the identity the upstream connect request carried, and write it onto the socket so it survives a hibernation. */
  private extractAgentHostMeta(url: URL, request: Request | undefined, ws: WebSocket) {
    const identity = readUpstreamIdentity(url, request);
    if (identity.agentHostId !== undefined) this.agentHostId = identity.agentHostId;
    if (identity.apiKey) this.agentHostApiKey = identity.apiKey;
    this.hostGatesLevel = identity.gates;
    patchAttachment(ws, {
      agentHostId: this.agentHostId ?? undefined,
      apiKey: this.agentHostApiKey ?? undefined,
      gates: this.hostGatesLevel,
    } satisfies UpstreamAttachment);
  }

  private attachUpstream(ws: WebSocket) {
    // Close any existing upstream connection
    if (this.upstreamSocket && this.upstreamSocket !== ws) {
      try { this.upstreamSocket.close(1001, 'replaced'); } catch (error) {
        this.reportError(error, { operation: 'attachUpstream' });
      }
    }
    this.upstreamSocket = ws;

    // Presence: this DO holds the connection, so it reports the attach — ONE write
    // (`connected` + `last_seen_at`), after which nothing refreshes the row while it stays up.
    void this.api.call(PRESENCE_PATH, { connected: true }, 'presenceAttach');

    // Tell the agentHost it is connected
    ws.send(JSON.stringify({ type: 'relay_connected' }));

    // Notify any waiting clients that the agentHost is now online
    this.relay.broadcast(JSON.stringify({ type: 'agent_host_online' }));
  }

  private onUpstreamFrame(data: string) {
    // Egress replies are answers to a specific in-flight request, not relay traffic:
    // they carry the provider's own response body and must never be broadcast to
    // browser clients. Claimed BEFORE the broadcast for exactly that reason.
    if (this.egress.resolve(data)) return;
    // Broadcast every upstream message to all connected clients
    this.relay.broadcast(data);
    // Persist complete messages (not deltas) to Postgres
    this.handleUpstreamMessage(data);
  }

  // ---------------------------------------------------------------------------
  // Clients (browser sessions)
  // ---------------------------------------------------------------------------

  private attachClient(ws: WebSocket) {
    this.relay.add(ws);

    // Immediately tell the client whether the agentHost is connected
    this.sendFrame(ws, { type: this.upstreamSocket === null ? 'agent_host_offline' : 'agent_host_online' });

    // Replay buffered history so the browser sees recent messages immediately
    if (this.chat.history.length > 0) {
      this.sendFrame(ws, { type: 'chat.history', messages: this.chat.history });
    }
    for (const entry of this.chat.logLines) this.sendFrame(ws, logFrame(entry));
  }

  private onClientFrame(ws: WebSocket, data: string) {
    // Track session and mirror outgoing user chat across all browser clients
    this.handleClientMessage(data);
    // Forward client messages to the upstream agentHost
    if (this.upstreamSocket?.readyState === WebSocket.OPEN) {
      this.upstreamSocket.send(data);
    } else {
      this.sendFrame(ws, { type: 'agent_host_offline' });
    }
  }

  // ---------------------------------------------------------------------------
  // Chat message handling
  // ---------------------------------------------------------------------------

  /** Track session key from outgoing client messages. */
  private handleClientMessage(data: string) {
    const msg = parseJsonFrame(data) as { type?: string; session?: string; message?: string } | null;
    if (!msg) return;
    if (msg.type === 'session.new') {
      // New session — reset buffer and seq but keep tracking
      this.chat.resetSession();
    }
    if (msg.session) {
      this.chat.currentSessionKey = msg.session;
    }

    if (msg.type === 'chat' && typeof msg.message === 'string' && msg.message.trim().length > 0) {
      const session = (msg.session && msg.session.trim().length > 0) ? msg.session.trim() : this.chat.currentSessionKey;
      // Mirror outgoing user message to all connected browser clients immediately
      this.relay.broadcast(
        JSON.stringify({
          type: 'chat.message',
          role: 'user',
          text: msg.message,
          session,
          ephemeral: true,
        }),
      );

      // Emit a lightweight log line so Logs tab reflects chat activity
      this.emitLog('info', `[chat] user: ${msg.message}`);

      // Persist outgoing user message even if upstream doesn't echo it back
      this.chat.currentSessionKey = session;
      this.appendAndPersistMessage({ role: 'user', content: msg.message });
    }
  }

  /** Persist complete chat messages from upstream. Deltas are skipped. */
  private handleUpstreamMessage(data: string) {
    const msg = classifyUpstreamFrame(parseJsonFrame(data));
    if (!msg) return;
    if (typeof msg.session === 'string' && msg.session.trim().length > 0) {
      this.chat.currentSessionKey = msg.session.trim();
    }
    persistUpstreamFrame(msg, {
      api: this.api,
      persistQueue: this.persistQueue,
      onChatMessage: (role, text) => {
        // Emit a lightweight log line so Logs tab reflects chat activity
        this.emitLog('info', `[chat] ${role}: ${text}`);
        this.appendAndPersistMessage({ role, content: text });
      },
    });
  }

  /** Add to in-memory history and persist asynchronously. */
  private appendAndPersistMessage(msg: { role: string; content: string }) {
    const buffered = this.chat.append(msg);
    this.persistQueue.message(this.chat.currentSessionKey, buffered);
  }

  private emitLog(level: string, message: string, executionId?: number) {
    const entry = this.chat.appendLog(level, message, executionId);
    this.relay.broadcast(JSON.stringify(logFrame(entry)));
  }

  // usage.snapshot (P2-2), tool.audit (P2-4) and file.change frames are persisted
  // through `persistQueue`, batched per kind — see persistUpstreamFrame.

  // ---------------------------------------------------------------------------
  // Egress
  // ---------------------------------------------------------------------------

  /**
   * Send one `host.egress.request` and hold this HTTP request open until the host
   * answers, times out, or disconnects.
   *
   * Returns 409 `agent_host_offline` rather than hanging when nothing is connected —
   * the caller (a vendor module) needs to fall back to direct egress immediately, not
   * to sit on a request that can never be answered.
   */
  private async relayEgress(payload: Record<string, unknown>): Promise<Response> {
    const outcome = await this.egress.request(payload, {
      isOpen: () => this.upstreamSocket?.readyState === WebSocket.OPEN,
      send: (frame) => this.sendUpstream(frame),
    });
    return this.json(outcome.body, outcome.status);
  }

  /** Send a JSON-serializable frame to the connected agent host. Returns false
   *  (without throwing) when no agent host is online. */
  private sendUpstream(frame: unknown): boolean {
    if (this.upstreamSocket?.readyState !== WebSocket.OPEN) return false;
    this.upstreamSocket.send(JSON.stringify(frame));
    return true;
  }
}
