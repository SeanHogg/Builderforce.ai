/**
 * How the gateway routed a turn — read from its `_builderforce` block: the terminal frame of a stream
 * (`api/.../streamDiagnostics.ts`) or the envelope of a JSON answer (`chatCompletionResponse.ts`).
 * Split out of `streamChatCompletion.ts`, which re-exports the types.
 */

/** One model the gateway tried and left before the one that answered. */
export interface GatewayFailover {
  model: string;
  vendor: string;
  code: number;
  kind?: string;
}

/**
 * How the gateway routed this turn. Without it a run could only see the model that
 * answered, never the coders it was seeded with or the ones that refused: chat #6 ran
 * hundreds of `code` turns on MiniMax Flash with Grok and Kimi connected, and nothing
 * on the client could say why.
 */
export interface GatewayRouting {
  /** Every model tried and left, in order. */
  failovers: GatewayFailover[];
  /** The head of the candidate chain the gateway walked. */
  candidates?: string[];
  traceId?: string;
  /** The `max_tokens` the request went upstream with, after the gateway's plan / guest clamp (`completionInterruption`). */
  maxTokens?: number;
}

/** The field the gateway's diagnostics block is carried in. */
const GATEWAY_ROUTING_FIELD = '_builderforce';

/**
 * The routing so far, updated by what a chunk or answer carries. A later block only ADDS: one that names
 * no failovers (a `maxTokens`-only frame) keeps the failovers already read, never wipes them.
 */
export function readGatewayRouting(frame: unknown, previous?: GatewayRouting): GatewayRouting | undefined {
  const next = parseGatewayRouting(frame);
  if (!next || !previous) return next ?? previous;
  return { ...previous, ...next, failovers: next.failovers.length > 0 ? next.failovers : previous.failovers };
}

/** The routing one chunk or answer carries, or undefined when it carries none (or a malformed one). */
function parseGatewayRouting(frame: unknown): GatewayRouting | undefined {
  const raw = (frame as Record<string, unknown> | null)?.[GATEWAY_ROUTING_FIELD] as Record<string, unknown> | undefined;
  if (!raw) return undefined;
  const maxTokens = typeof raw.maxTokens === 'number' && raw.maxTokens > 0 ? raw.maxTokens : undefined;
  // A JSON envelope names `failovers` only when there were some; its output ceiling is still worth reading.
  if (!Array.isArray(raw.failovers)) return maxTokens !== undefined ? { failovers: [], maxTokens } : undefined;
  const failovers = raw.failovers.flatMap((f): GatewayFailover[] => {
    const o = f as Partial<GatewayFailover> | null;
    return o && typeof o.model === 'string' ? [{ model: o.model, vendor: String(o.vendor ?? ''), code: Number.isFinite(Number(o.code)) ? Number(o.code) : 0, ...(o.kind ? { kind: String(o.kind) } : {}) }] : [];
  });
  const candidates = Array.isArray(raw.candidates) ? raw.candidates.filter((c): c is string => typeof c === 'string') : undefined;
  return {
    failovers,
    ...(candidates?.length ? { candidates } : {}),
    ...(typeof raw.traceId === 'string' ? { traceId: raw.traceId } : {}),
    ...(maxTokens !== undefined ? { maxTokens } : {}),
  };
}
