/**
 * Host egress broker: the one REQUEST/response exchange on an otherwise fire-and-forget relay.
 *
 * `POST /host-egress` asks the connected host to run ONE outbound HTTP call from its own machine
 * (a provider that refuses our cloud egress is only reachable that way). The DO holds the HTTP
 * request open and resolves it when the matching `host.egress.response` frame comes back; this
 * module owns that correlation so the DO class stays a thin shell.
 */

import { parseJsonFrame } from '../../domain/shared/json';

/** An in-flight `POST /host-egress` waiting on its `host.egress.response` frame. */
interface PendingEgress {
  resolve: (frame: Record<string, unknown>) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** Ceiling on how long a relayed call may hold a DO request open. Above the gateway's
 *  own per-vendor deadline, so the vendor timeout is what a caller normally sees; this
 *  only stops a wedged host leaking pending entries forever. */
export const EGRESS_TIMEOUT_MS = 120_000;

/** What the broker needs from the DO: whether the host is reachable, and a way to put a frame on its wire. */
export interface EgressUpstream {
  isOpen(): boolean;
  send(frame: unknown): boolean;
}

/** The HTTP outcome of one relayed call. */
export interface EgressOutcome {
  status: number;
  body: Record<string, unknown>;
}

export class HostEgressBroker {
  /** In-flight relayed HTTP calls, keyed by request id. */
  private readonly pending = new Map<string, PendingEgress>();

  /**
   * Send one `host.egress.request` and wait until the host answers, times out, or disconnects.
   *
   * Returns 409 `agent_host_offline` rather than hanging when nothing is connected —
   * the caller (a vendor module) needs to fall back to direct egress immediately, not
   * to sit on a request that can never be answered.
   */
  async request(payload: Record<string, unknown>, upstream: EgressUpstream): Promise<EgressOutcome> {
    const requestId =
      typeof payload.requestId === 'string' && payload.requestId.length > 0
        ? payload.requestId
        : crypto.randomUUID();

    if (!upstream.isOpen()) {
      return { status: 409, body: { ok: false, delivered: false, error: 'agent_host_offline' } };
    }

    const frame = await new Promise<Record<string, unknown> | null>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        resolve(null);
      }, EGRESS_TIMEOUT_MS);
      this.pending.set(requestId, {
        resolve: (f) => { clearTimeout(timer); resolve(f); },
        timer,
      });
      if (!upstream.send({ ...payload, type: 'host.egress.request', requestId })) {
        clearTimeout(timer);
        this.pending.delete(requestId);
        resolve(null);
      }
    });

    if (!frame) {
      return { status: 504, body: { ok: false, delivered: false, error: 'agent_host_timeout' } };
    }
    // A frame carrying an error — a blocked destination, a network failure, or the
    // synthetic one `failAll` raises on disconnect — is NOT a success with an
    // empty payload. Reporting `ok: true` here would hand the vendor layer a null
    // response to interpret, which is exactly how "the relay broke" gets misread as
    // "the provider answered strangely".
    const error = typeof frame.error === 'string' ? frame.error : null;
    if (error || !frame.response) {
      const offline = error === 'agent_host_offline';
      return {
        status: offline ? 409 : 502,
        body: { ok: false, delivered: !offline, error: error ?? 'egress_failed' },
      };
    }
    return { status: 200, body: { ok: true, delivered: true, response: frame.response } };
  }

  /** Resolve a waiting {@link request} call. Returns true when the frame was an
   *  egress reply, so the caller can stop before broadcasting it — a relayed response
   *  carries the provider's payload and has no business reaching browser clients. */
  resolve(data: string): boolean {
    const msg = parseJsonFrame(data) as { type?: unknown; requestId?: unknown } | null;
    if (msg?.type !== 'host.egress.response') return false;
    const requestId = typeof msg.requestId === 'string' ? msg.requestId : '';
    const pending = requestId ? this.pending.get(requestId) : undefined;
    if (pending) {
      this.pending.delete(requestId);
      pending.resolve(msg as Record<string, unknown>);
    }
    // Consume the frame either way: a late reply whose waiter already timed out is
    // still not something to broadcast.
    return true;
  }

  /** Fail every waiter at once — a disconnected host will never answer, and leaving
   *  them to time out individually would stall each caller for the full ceiling. */
  failAll(): void {
    for (const [, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.resolve({ error: 'agent_host_offline' });
    }
    this.pending.clear();
  }
}
