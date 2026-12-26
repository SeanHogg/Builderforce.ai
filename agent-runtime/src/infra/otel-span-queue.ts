/**
 * The batched queue of spans bound for the Builderforce OTel ingest endpoint, and the host link they are
 * sent on. Spans leave in ONE POST (an array) every {@link OTEL_FLUSH_SPANS} spans or
 * {@link OTEL_FLUSH_MS}, instead of one request per span — each request is a database write on the server.
 *
 * A queued span belongs to the link it was recorded under: when the link changes, what is queued leaves on
 * the old one first, so it is never posted with another workspace's key.
 */

import { logDebug, logWarn } from "../logger.js";
import { normalizeBaseUrl } from "../utils/normalize-base-url.js";
import { fetchBuilderforce } from "./builderforce-http.js";

/** Flush the batch at this many queued spans… */
const OTEL_FLUSH_SPANS = 25;
/** …or this long after the first one was queued, whichever comes first. */
const OTEL_FLUSH_MS = 2_000;

/** How this host is linked to Builderforce.ai; `null` parts = not linked. */
export type HostTelemetryLink = {
  apiUrl: string | null;
  apiKey: string | null;
  agentNodeId: string | null;
  /** The workspace the host belongs to, when known. */
  tenantId: number | undefined;
};

export const UNLINKED: HostTelemetryLink = { apiUrl: null, apiKey: null, agentNodeId: null, tenantId: undefined };

export class OtelSpanQueue<Span extends { kind: string }> {
  private spans: Span[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private current: HostTelemetryLink = UNLINKED;

  get link(): HostTelemetryLink {
    return this.current;
  }

  /** Move to `next`. What is queued is settled under the link it was recorded on. */
  relink(next: HostTelemetryLink): void {
    const { apiUrl, apiKey, agentNodeId, tenantId } = this.current;
    if (apiUrl !== next.apiUrl || apiKey !== next.apiKey || agentNodeId !== next.agentNodeId) {
      this.flush();
    } else if (tenantId !== undefined && tenantId !== next.tenantId) {
      // The SAME key now answers for another workspace: a span that names a model of the old one has nowhere to go.
      const kept = this.spans.filter((span) => !span.kind.startsWith("own_model."));
      const dropped = this.spans.length - kept.length;
      if (dropped > 0) {
        logWarn(`[telemetry] ${dropped} own_model span(s) not sent: this host moved to another workspace before they left`);
      }
      this.spans = kept;
    }
    this.current = next;
  }

  /** Queue `span`. Dropped when the host is not linked, or its id is not one the server resolves. */
  push(span: Span): void {
    const { apiUrl, apiKey, agentNodeId } = this.current;
    if (!apiUrl || !apiKey || !agentNodeId || Number.isNaN(parseInt(agentNodeId, 10))) {
      return;
    }
    this.spans.push(span);
    if (this.spans.length >= OTEL_FLUSH_SPANS) {
      this.flush();
      return;
    }
    if (!this.timer) {
      this.timer = setTimeout(() => this.flush(), OTEL_FLUSH_MS);
      // A pending flush must never keep the process alive on its own.
      this.timer.unref?.();
    }
  }

  /** Send every queued span now (fire-and-forget). */
  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const batch = this.spans.splice(0);
    const { apiUrl, apiKey, agentNodeId } = this.current;
    if (batch.length === 0 || !apiUrl || !apiKey || !agentNodeId) {
      return;
    }
    // The server resolves a host from `Authorization: Bearer` + `X-AgentHost-Id` (or
    // `?agentHostId=`); a bare bearer key names no host and is refused with a 401.
    fetchBuilderforce(
      `${normalizeBaseUrl(apiUrl)}/api/telemetry/spans`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-AgentHost-Id": agentNodeId,
        },
        body: JSON.stringify(batch),
      },
      apiKey,
    ).catch((err) => logDebug(`[telemetry] otel proxy forward failed: ${String(err)}`));
  }
}
