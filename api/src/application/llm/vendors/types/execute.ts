/**
 * The shared OpenAI-compatible REQUEST BODY builder and the shared HTTP transports
 * (non-streaming POST, chat completion, chat completion stream) every vendor rides.
 */

import { reportCaughtError } from '../../../observability/caughtErrorReporter';
import { applyPromptCaching } from '../../promptCaching';
import { needsMessageShapeSanitizing, sanitizeMessageShape, type ChatMessageLike } from '../../messageShapeSanitizer';
import { repairToolCallArguments } from '../../toolCallArguments';
import { createSseFrameParser } from '@builderforce/agent-tools/a2a/sse';
import { parseSseFrameJson } from '../../sseJsonFrames';
import { parseOpenAIResponse, type ResponseParser, type VendorCallParams, type VendorCallResult, type VendorEgress, type VendorStreamResult } from './call';
import { AUTH_STATUSES, CASCADE_STATUSES, VendorRetryableError, VendorSchemaError } from './errors';
import { throwWithUpstreamDiagnostic } from './diagnostics';
import { CAPACITY_LIMIT_MARKER, isCapacityLimitBody, isSchemaComplexityBody, throwClassified4xx } from './classifiers';
import { fetchWithVendorTimeout } from './transport';
import { promptCacheKeyEntry, withoutPromptCacheKey } from './promptCacheKey';
import type { VendorId } from './module';

// ---------------------------------------------------------------------------
// Shared OpenAI-compatible request body builder
//
// Every OpenAI-shaped vendor (openrouter / nvidia / cerebras / googleai /
// cloudflare) was hand-rolling the SAME `{ model, messages, tools, tool_choice,
// max_tokens, temperature, top_p, ...extraBody }` body. This is the single source.
// Per-vendor quirks ride the small `opts` (Cerebras's `max_completion_tokens`,
// OpenRouter's prompt-cache message transform + schema sanitize) so the shape lives
// in ONE place. (Ollama is genuinely different — native `options`/NDJSON — and keeps
// its own builder.)
// ---------------------------------------------------------------------------

export interface OpenAIChatBodyOptions {
  /** Field name for the output-token cap. Cerebras prefers `max_completion_tokens`. */
  maxTokensField?: 'max_tokens' | 'max_completion_tokens';
  /** Transform the passthrough `extraBody` (e.g. strip JSON-Schema keywords a strict
   *  vendor validator rejects). */
  transformExtra?: (extraBody: Record<string, unknown> | undefined) => Record<string, unknown> | undefined;
  /** Opt out of prompt-cache breakpoint injection. Default OFF (caching ON for every
   *  call) — `applyPromptCaching` no-ops for non-caching-capable models, so it is safe
   *  everywhere and only marks the stable prefix on caching-capable (Anthropic-family)
   *  ids, where re-sending a large coding prefix every turn would otherwise pay full
   *  price instead of the ~0.1x cache-read rate. */
  noCache?: boolean;
  /** The provider chooses sampling per model: no `temperature` / `top_p` is sent. Kimi
   *  Code's K3 accepts only `temperature: 1` and 400s every other value. */
  providerSampling?: boolean;
  /** The vendor honours `prompt_cache_key` — see `VendorModule.acceptsPromptCacheKey`.
   *  Default OFF: the field is dropped, because a strict vendor 400s an unknown field. */
  acceptsPromptCacheKey?: boolean;
}

export function buildOpenAIChatBody(params: VendorCallParams, opts?: OpenAIChatBodyOptions): Record<string, unknown> {
  const { model, messages, tools, toolChoice, maxTokens, temperature, topP, extraBody } = params;
  const mtField = opts?.maxTokensField ?? 'max_tokens';
  // Cache the stable prefix on EVERY call by default (no-op for non-caching models).
  // Strict vendors (Gemini and anything else the catalog marks as a limited
  // decoder) reject histories every other vendor accepts — a non-user-leading
  // transcript, an empty tool-call `arguments`, consecutive same-role turns — with a
  // bare `INVALID_ARGUMENT` that names no field. Reshaping happens HERE because this
  // is the one seam every OpenAI-shaped vendor builds its body through, and because
  // it is PER CANDIDATE: the same conversation must be sent verbatim to a permissive
  // vendor and reshaped only for the strict one it might fail over to. Returns the
  // same array by reference when nothing needed fixing.
  // Before that, for EVERY vendor: a replayed tool call whose `arguments` is not JSON
  // (a call the run declined to execute) goes out as `{}` — see toolCallArguments.ts.
  const history = repairToolCallArguments(messages as unknown as ChatMessageLike[]);
  const shaped = (needsMessageShapeSanitizing(model) ? sanitizeMessageShape(history) : history) as unknown as typeof messages;
  const msgs = opts?.noCache ? shaped : applyPromptCaching(shaped, model, params.cacheTtl);
  const extra = withoutPromptCacheKey(opts?.transformExtra ? opts.transformExtra(extraBody) : extraBody);
  return {
    model,
    messages: msgs,
    ...(tools ? { tools } : {}),
    ...(toolChoice ? { tool_choice: toolChoice } : {}),
    ...(maxTokens != null ? { [mtField]: maxTokens } : {}),
    ...(temperature != null && !opts?.providerSampling ? { temperature } : {}),
    ...(topP != null && !opts?.providerSampling ? { top_p: topP } : {}),
    ...extra,
    // After extra, and only for a vendor that declares it: a vendor transform must not
    // drop or clobber the caller's key, and a strict vendor must never receive it.
    ...promptCacheKeyEntry(extraBody, opts?.acceptsPromptCacheKey === true),
  };
}

/**
 * Forward the three optional per-call passthrough fields (`title`, `timeoutMs`,
 * `signal`) as a spreadable object, omitting each when unset. Every OpenAI-shaped
 * vendor module (openaiCompatible factory, googleai, cloudflare, openrouter,
 * ollama) hand-rolled this identical triple-spread; this is the single source so
 * a new passthrough field is added in ONE place.
 */
export function forwardCallOpts(params: VendorCallParams): {
  title?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  egress?: VendorEgress;
  observeHeaders?: (headers: Headers) => void;
} {
  return {
    ...(params.title ? { title: params.title } : {}),
    ...(params.timeoutMs ? { timeoutMs: params.timeoutMs } : {}),
    ...(params.signal ? { signal: params.signal } : {}),
    ...(params.egress ? { egress: params.egress } : {}),
    ...(params.observeHeaders ? { observeHeaders: params.observeHeaders } : {}),
  };
}

// ---------------------------------------------------------------------------
// The status ladder — ONE copy for the streamed and non-streamed transports
// ---------------------------------------------------------------------------

/**
 * Throw for a non-OK upstream status: CASCADE statuses and capacity/billing bodies are
 * retryable (a capacity body wins over the generic auth bucket — Kimi Code reports an
 * exhausted billing-cycle allowance as HTTP 403, where the key is valid and replacing it
 * cannot help), AUTH statuses log `authLog` and cascade with `authMessage`, anything else
 * goes to `onFatal`. The two transports differ only in those two auth strings.
 */
function throwStatusLadder(
  vendorId: string,
  model: string,
  status: number,
  errText: string,
  auth: { log: string; message: string },
  onFatal: (vendorId: string, model: string, status: number, errText: string) => never,
): never {
  if (CASCADE_STATUSES.has(status)) {
    throw new VendorRetryableError(vendorId, model, status, errText.slice(0, 240));
  }
  if (isCapacityLimitBody(errText)) {
    throw new VendorRetryableError(
      vendorId,
      model,
      429,
      `${CAPACITY_LIMIT_MARKER} (upstream ${status}): ${errText.slice(0, 200)}`,
    );
  }
  if (AUTH_STATUSES.has(status)) {
    console.error(auth.log, errText.slice(0, 200));
    throw new VendorRetryableError(vendorId, model, status, auth.message);
  }
  return onFatal(vendorId, model, status, errText);
}

// ---------------------------------------------------------------------------
// Shared HTTP transport for non-streaming requests
//
// `executeVendorPost` is the ONE POST-JSON-with-Bearer transport every
// non-streaming surface rides: it does the fetch (with the per-vendor timeout +
// abort classification), the optional 200-with-embedded-`{error}` guard, and the
// CASCADE / AUTH / fatal status ladder. Each surface passes its own
// `parseResponse`, its `logPrefix` + auth failover noun, an optional
// `onEmbeddedError` (chat/embeddings check the embedded body; image does not),
// and an `onFatal` (chat → `throwClassified4xx`; image/embeddings →
// `VendorFatalError`). This preserves each surface's EXACT error classes and log
// prefixes while collapsing three near-identical transports into one.
// ---------------------------------------------------------------------------

export async function executeVendorPost<T>(args: {
  vendorId: string;
  endpoint: string;
  apiKey: string;
  model: string;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Alternate origin for this call — see {@link VendorEgress}. */
  egress?: VendorEgress;
  /** See `VendorCallParams.observeHeaders`. */
  observeHeaders?: (headers: Headers) => void;
  /** HTTP method. `GET` sends no body (the request is fully described by the
   *  endpoint URL — e.g. Pollinations' prompt-in-path image API). Default `POST`. */
  method?: 'POST' | 'GET';
  /** `Authorization` header value. Default `Bearer <apiKey>`; `null` omits the
   *  header for vendors that authenticate another way (Google's `x-goog-api-key`,
   *  passed through `headers`). */
  authorization?: string | null;
  /** Reads a 2xx body into the value `parseResponse` receives. Default
   *  `resp.json()`; the image surface overrides it for vendors that answer with
   *  raw image bytes rather than JSON. */
  readOk?: (resp: Response) => Promise<unknown>;
  /** Console log prefix for the auth-failure line, e.g. `vendors` / `imageVendors`. */
  logPrefix: string;
  /** Noun in the "Failing over to next <noun>." auth message (`model` / `vendor`). */
  authFailoverNoun: string;
  parseResponse: (raw: unknown) => T;
  /** Called (throws) when a 200 OK carries an embedded `{ error }`. Omit to skip
   *  the embedded-error guard entirely (the image surface has none). */
  onEmbeddedError?: (vendorId: string, model: string, msg: string) => never;
  /** Called (throws) for a non-cascade, non-auth 4xx (400/422 etc.). */
  onFatal: (vendorId: string, model: string, status: number, errText: string) => never;
}): Promise<T> {
  const {
    vendorId, endpoint, apiKey, model, body, headers, timeoutMs, signal, egress, observeHeaders,
    logPrefix, authFailoverNoun, parseResponse, onEmbeddedError, onFatal,
  } = args;
  const method = args.method ?? 'POST';
  const authorization = args.authorization === undefined ? `Bearer ${apiKey}` : args.authorization;

  // Per-vendor timeout — see fetchWithVendorTimeout for rationale. Throws
  // VendorRetryableError on timeout/network, so there's no catch block here.
  const resp = await fetchWithVendorTimeout(vendorId, model, endpoint, {
    method,
    headers: {
      ...(authorization ? { Authorization: authorization } : {}),
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      ...(headers ?? {}),
    },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  }, timeoutMs, signal, egress, observeHeaders);

  if (resp.ok) {
    const raw = args.readOk ? await args.readOk(resp) : await resp.json();
    // Some providers (notably OpenRouter) return 200 with { error: ... } embedded.
    if (onEmbeddedError && raw && typeof raw === 'object' && 'error' in raw && (raw as Record<string, unknown>)['error'] != null) {
      const errObj = (raw as Record<string, unknown>)['error'];
      const msg = (errObj && typeof errObj === 'object' && 'message' in errObj
        ? String((errObj as Record<string, unknown>)['message'])
        : JSON.stringify(errObj)).slice(0, 240);
      onEmbeddedError(vendorId, model, msg);
    }
    return parseResponse(raw);
  }

  const errText = (await resp.text()).slice(0, 400);

  // Capture the redacted evidence ONCE and attach it to whichever error the ladder
  // below throws. Doing it here rather than at each `new` keeps the classification
  // rules readable and means `onFatal` (whose signature is shared with the image and
  // embedding surfaces) needs no extra parameter.
  return throwWithUpstreamDiagnostic(endpoint, resp, errText, () => throwStatusLadder(vendorId, model, resp.status, errText, {
    log: `[${logPrefix}] ${vendorId}/${model} auth ${resp.status} — check ${vendorId.toUpperCase()}_API_KEY. Failing over to next ${authFailoverNoun}.`,
    message: `auth ${resp.status}: ${errText.slice(0, 200)}`,
  }, onFatal));
}

export async function executeChatCompletion(args: {
  vendorId: VendorId;
  endpoint: string;
  apiKey: string;
  model: string;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
  title?: string;
  parseResponse?: ResponseParser;
  timeoutMs?: number;
  signal?: AbortSignal;
  egress?: VendorEgress;
  observeHeaders?: (headers: Headers) => void;
}): Promise<VendorCallResult> {
  const { vendorId, endpoint, apiKey, model, body, headers, title, timeoutMs, signal, egress, observeHeaders } = args;
  const parseResponse = args.parseResponse ?? parseOpenAIResponse;

  return executeVendorPost<VendorCallResult>({
    vendorId,
    endpoint,
    apiKey,
    model,
    body,
    // X-Title first so a caller-supplied `headers` entry still wins (spread last).
    headers: { 'X-Title': title ?? 'Builderforce.ai', ...(headers ?? {}) },
    ...(timeoutMs != null ? { timeoutMs } : {}),
    ...(signal ? { signal } : {}),
    ...(egress ? { egress } : {}),
    ...(observeHeaders ? { observeHeaders } : {}),
    logPrefix: 'vendors',
    authFailoverNoun: 'model',
    parseResponse: (raw): VendorCallResult => {
      const parsed = parseResponse(raw);
      return { raw, content: parsed.content, ...(parsed.usage ? { usage: parsed.usage } : {}) };
    },
    onEmbeddedError: (vId, m, msg): never => {
      // A schema-too-complex rejection from Gemini-family upstreams routinely
      // arrives HERE — a 200 OK with the real cause buried in an embedded error
      // body (the `code: 0` failovers hired.video's trace showed). Classify it
      // as `schema` so an all-schema cascade surfaces a terminal 4xx instead of
      // cascading as a generic embedded/network failure and collapsing into 429.
      if (isSchemaComplexityBody(msg)) {
        throw new VendorSchemaError(vId, m, 200, msg);
      }
      throw new VendorRetryableError(vId, m, 0, `embedded: ${msg}`);
    },
    // 400/422 → fatal, UNLESS the body is a capacity/billing limit (failover-able).
    onFatal: throwClassified4xx,
  });
}

// ---------------------------------------------------------------------------
// Shared HTTP transport for streaming (SSE) requests
//
// Validates the first SSE chunk for embedded { "error": ... } payloads, which
// some vendors (OpenRouter especially) emit as a 200-OK with an error in the
// first data line. If detected, both peeked + pass-through legs are cancelled
// and a VendorRetryableError is thrown so the orchestrator can cascade.
// ---------------------------------------------------------------------------

export async function executeChatCompletionStream(args: {
  vendorId: VendorId;
  endpoint: string;
  apiKey: string;
  model: string;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
  title?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  egress?: VendorEgress;
  observeHeaders?: (headers: Headers) => void;
}): Promise<VendorStreamResult> {
  const { vendorId, endpoint, apiKey, model, body, headers, title, timeoutMs, signal, egress, observeHeaders } = args;

  const resp = await fetchWithVendorTimeout(vendorId, model, endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'X-Title': title ?? 'Builderforce.ai',
      ...(headers ?? {}),
    },
    body: JSON.stringify({ ...body, stream: true }),
  }, timeoutMs, signal, egress, observeHeaders);

  if (!resp.ok) {
    const errText = (await resp.text()).slice(0, 400);
    // Same single-capture / attach-on-the-way-out shape as `executeVendorPost`, so a
    // streamed failure carries the identical evidence as a non-streamed one.
    throwWithUpstreamDiagnostic(endpoint, resp, errText, () => throwStatusLadder(vendorId, model, resp.status, errText, {
      log: `[vendors] ${vendorId}/${model} stream auth ${resp.status} — check ${vendorId.toUpperCase()}_API_KEY.`,
      message: `auth ${resp.status}`,
    }, throwClassified4xx));
  }

  if (!resp.body) {
    throw new VendorRetryableError(vendorId, model, 0, 'empty stream body');
  }

  // Tee — one leg to peek for embedded error, one to pass through to the caller.
  const [peek, pass] = resp.body.tee();
  const reader = peek.getReader();
  const { value: firstChunk } = await reader.read();
  reader.cancel().catch((error) => { /* ignore */
    reportCaughtError(error, { source: 'application/llm/vendors/types/execute.ts', operation: 'executeChatCompletionStream' });
  });
  const firstText = firstChunk ? new TextDecoder().decode(firstChunk) : '';

  if (isChunkError(firstText)) {
    await pass.cancel().catch((error) => { /* ignore */
      reportCaughtError(error, { source: 'application/llm/vendors/types/execute.ts', operation: 'executeChatCompletionStream' });
    });
    // Schema-too-complex can also surface as a first-chunk embedded error on the
    // streaming surface — classify it the same way so the cascade tags it
    // `schema` (terminal-eligible) rather than a generic embedded failure.
    if (isSchemaComplexityBody(firstText)) {
      throw new VendorSchemaError(vendorId, model, 200, firstText.slice(0, 200));
    }
    throw new VendorRetryableError(vendorId, model, 0, `embedded chunk error: ${firstText.slice(0, 200)}`);
  }

  return {
    response: new Response(pass, {
      status: resp.status,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Transfer-Encoding': 'chunked',
      },
    }),
  };
}

/** Detect a provider error embedded in the first SSE chunk. Uses the shared
 *  SSE frame parser, so a spaceless `data:{…}` frame parses too — the old
 *  hand-rolled `slice(6)` here silently chopped a character off such a frame and
 *  mis-fired the fallback. */
function isChunkError(text: string): boolean {
  if (!text.includes('"error"')) return false;
  const parser = createSseFrameParser();
  const [frame] = [...parser.push(text), ...parser.end()];
  if (!frame) return true; // mentions "error" without a data line — be safe
  const parsed = parseSseFrameJson(frame);
  if (parsed === undefined || typeof parsed !== 'object' || parsed === null) {
    return true; // unparseable / [DONE] but mentions "error" — treat as error
  }
  return 'error' in parsed && (parsed as Record<string, unknown>)['error'] != null;
}
