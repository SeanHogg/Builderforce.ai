/**
 * THE contract every engine that runs INSIDE the page implements (PRD 34 §3.4) — Chrome's
 * built-in model (Prompt API), WebLLM and our WebGPU `bfi`.
 *
 * An engine answers two questions and nothing else: what it can serve right now (a probe
 * shaped exactly like an HTTP runtime's, so the shared plan reads it unchanged) and a
 * chat completion as OpenAI chunks. Turning that into the `fetch` the shared streamer
 * drives — SSE framing, failover statuses, the non-streaming answer — is the ONE shim's
 * (`pageEnginesFetch`), never an engine's.
 */

import type { LocalRuntimeId, LocalRuntimeProbe } from '@seanhogg/builderforce-local-inference';
import { LOCAL_ENGINE_FAILURE_LABEL } from '../localEngineFailure';
import { reportPageEngineFailure } from './engineFailure';

/** The request as the streamer sends it: OpenAI `chat.completions` JSON. Gateway-only
 *  fields ride along; an engine reads what it needs and ignores the rest. */
export interface ChatCompletionsRequest {
  model?: unknown;
  messages?: unknown;
  tools?: unknown;
  stream?: unknown;
  [field: string]: unknown;
}

/** One OpenAI `chat.completion.chunk` — the shape every engine yields. */
export interface ChatCompletionChunk {
  id?: string;
  model?: string;
  choices: Array<{
    index: number;
    delta: {
      role?: string;
      content?: string | null;
      tool_calls?: Array<{
        index: number;
        id?: string;
        type?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
    finish_reason: string | null;
  }>;
  usage?: Record<string, unknown> | null;
}

export interface PageEngine {
  runtime: LocalRuntimeId;
  /** The non-routable root its chat route is answered at (`http://<runtime>.local`). */
  baseUrl: string;
  /** What it can serve right now, or null when nothing is ready. NEVER downloads, never
   *  throws; memoized, so asking per turn is free while nothing moved. */
  probe(options?: { fresh?: boolean }): Promise<LocalRuntimeProbe | null>;
  /** Drop the memoized probe — a model was downloaded or removed. */
  invalidate(): void;
  /**
   * The completion as OpenAI chunks. Anything that stops it from STARTING — a refusal,
   * a model not downloaded, an oversized prompt — is thrown before the iterable is
   * returned (or by its first pull) as a {@link PageEngineError}, so the shim answers a
   * non-2xx and the failover moves on before the user saw anything.
   */
  chatCompletions(body: ChatCompletionsRequest, signal?: AbortSignal): Promise<AsyncIterable<ChatCompletionChunk>>;
}

/** A refusal with the HTTP status the shim answers it with. */
export class PageEngineError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string = code) {
    super(message);
    this.name = 'PageEngineError';
    this.status = status;
    this.code = code;
  }
}

/** Keep the same status and runtime code across local and remote chat transports. */
export function chatFailure(runtime: LocalRuntimeId, error: unknown): PageEngineError {
  if (error instanceof PageEngineError) return error;
  reportPageEngineFailure(runtime, 'chat', error);
  return new PageEngineError(500, runtime + '_engine_failed', errorMessage(error));
}

/** Transcripts keep only the message. Preserve the codes the banner can translate,
 *  leaving unrecognized engine details verbatim alongside the structured code. */
export function codedMessage(e: PageEngineError): string {
  if (!Object.hasOwn(LOCAL_ENGINE_FAILURE_LABEL, e.code) || e.message.includes(e.code)) return e.message;
  return e.code + ': ' + e.message;
}

/** What an aborted request rejects with — re-thrown, never answered with a status. */
export const abortReason = (signal: AbortSignal): unknown => signal.reason ?? new DOMException('Aborted', 'AbortError');

export const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** A request's `tools` carries at least one tool. */
export const hasTools = (body: ChatCompletionsRequest): boolean => Array.isArray(body.tools) && body.tools.length > 0;

/**
 * A memoizing probe — the shape every engine's probe wants, and the ONE place a probe
 * failure is handled. Concurrent callers share one in-flight answer; `fresh` forces a
 * re-probe (a picker being opened). A throwing probe reads as null — "no engine here" is
 * the normal case on most browsers — but its reason is reported, never dropped, so a
 * downloaded model that stops being offered can be explained. Every caller downstream
 * (`probePageEngines`, the plan) relies on this: an engine's probe never rejects.
 */
export function memoizedProbe(
  runtime: LocalRuntimeId,
  run: () => Promise<LocalRuntimeProbe | null>,
  config: { ttlMs?: number; now?: () => number } = {},
): Pick<PageEngine, 'probe' | 'invalidate'> {
  const ttlMs = config.ttlMs ?? PAGE_ENGINE_PROBE_TTL_MS;
  const now = config.now ?? (() => Date.now());
  let memo: { at: number; value: Promise<LocalRuntimeProbe | null> } | undefined;
  return {
    probe(options = {}) {
      const at = now();
      if (!options.fresh && memo && at - memo.at < ttlMs) return memo.value;
      const value = run().catch((e: unknown) => {
        reportPageEngineFailure(runtime, 'probe', e);
        return null;
      });
      memo = { at, value };
      return value;
    },
    invalidate() {
      memo = undefined;
    },
  };
}

/** How long a page engine's answer is trusted. It changes only when a download finishes,
 *  a model is removed or a policy flips — asking per turn would be pure overhead. */
export const PAGE_ENGINE_PROBE_TTL_MS = 30_000;
