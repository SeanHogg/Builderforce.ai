/**
 * responsesStream — the ONE Responses-API-SSE → OpenAI-chat-SSE passthrough.
 *
 * The third piece of the shared Responses path, alongside {@link ./responsesApi}
 * (request/response translation) and {@link ./pseudoStream} (the one-shot replay).
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 * Both Responses vendors (`openai-codex`, `xai-oauth`) used to answer `callStream`
 * by running the NON-streaming call to completion and then replaying the finished
 * answer as a single synthetic `chat.completion.chunk`. Functionally correct, but
 * it threw away the whole point of streaming: a consumer reading a long Codex
 * answer waited for the entire generation before seeing its first token. The Codex
 * backend has always emitted real `response.output_text.delta` frames — we were
 * buffering them and then pretending.
 *
 * This module transforms those frames as they arrive:
 *
 *   response.created                       → capture the response id
 *   response.output_text.delta             → a content delta chunk
 *   response.output_item.added(function_call)
 *                                          → open a tool_call slot (id + name), with
 *                                            its arguments when the frame carries them
 *                                            (xAI delivers a streamed call WHOLE)
 *   response.function_call_arguments.delta → an arguments delta on that slot
 *   response.function_call_arguments.done / response.output_item.done
 *                                          → the WHOLE arguments, when no delta
 *                                            carried them (opening the slot if needed)
 *   response.completed                     → any call or text ONLY the terminal
 *                                            output carries, the finish_reason chunk
 *                                            (with the upstream evidence), the
 *                                            usage-only chunk, then `[DONE]`
 *   response.incomplete                    → the same, with finish_reason `length`
 *   response.failed / error                → an OpenAI-shaped error frame
 *
 * The emitted shape is byte-for-byte the contract {@link pseudoStreamFromCall}
 * already produces (content/tool_calls chunk → usage-only chunk → `[DONE]`), so
 * every downstream consumer — `streamChatCompletion`'s `readUsage`, the per-chunk
 * `model` provenance fallback — is unchanged. Only the arrival time differs.
 *
 * IN-BAND FAILURES: a Responses stream can answer `200 OK` and then fail in a
 * `response.failed` frame. {@link peekResponsesStreamError} tees the body and
 * inspects the first chunk for exactly that, mirroring `executeChatCompletionStream`'s
 * first-chunk sniff, so an upstream failure still raises a retryable vendor error
 * the cascade can act on instead of surfacing as an empty answer.
 *
 * Layout: `./responsesStream/events` (event shape + pure helpers), `./responsesStream/translator`
 * (the stateful event → frame translator), `./responsesStream/peek` (the in-band sniff).
 * This file owns the stream plumbing and is the import path every caller uses.
 */
import { createSseJsonReader } from '../sseJsonFrames';
import { createResponsesTranslator } from './responsesStream/translator';
import type { ResponsesStreamEvent } from './responsesStream/events';

export { peekResponsesStreamError } from './responsesStream/peek';

/**
 * Transform a Responses-API SSE body into an OpenAI-compatible chat SSE body,
 * emitting each delta as it arrives.
 *
 * Buffers only up to the next newline — never the whole generation — so the first
 * `response.output_text.delta` reaches the consumer as soon as the upstream sends it.
 */
export function responsesSseToChatSse(
  body: ReadableStream<Uint8Array>,
  opts: {
    model: string;
    /**
     * Handed the finished turn's output items (reasoning and function calls, in
     * output order) once it completes, before the stream closes — so a vendor can keep
     * what the chat shape has no slot for (`reasoningReplay.ts`). Never called for a
     * turn that failed, was cut off, or ended without its terminal frame.
     */
    onTurnComplete?: (items: ReadonlyArray<Record<string, unknown>>) => Promise<void>;
  },
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  /** Frames carry their SSE `event:` name — xAI may put the type only there, not in the JSON. */
  const sse = createSseJsonReader();
  const translator = createResponsesTranslator({ model: opts.model });

  const reader = body.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          // An upstream that ends without `response.completed` still owes the
          // consumer a terminated stream, or the reader hangs until timeout.
          for (const frame of translator.finishAtEof()) controller.enqueue(encoder.encode(frame));
          controller.close();
          return;
        }
        // The shared frame parser holds an incomplete trailing frame until the next read.
        let emitted = false;
        for (const { event: eventName, json: parsed } of sse.push(decoder.decode(value, { stream: true }))) {
          const event = (parsed && typeof parsed === 'object'
            ? { ...(parsed as object) }
            : parsed) as ResponsesStreamEvent;
          if (!event.type && eventName) event.type = eventName;
          for (const frame of translator.translate(event)) {
            controller.enqueue(encoder.encode(frame));
            emitted = true;
          }
        }
        // A terminal frame has been sent: stop reading, so an aborted generation is not
        // left running (and billing) upstream while nothing consumes it.
        if (translator.isClosed()) {
          // Awaited while the response is still open, so the Worker cannot drop the
          // write once the client has its last byte. Best-effort: a failed save only
          // costs the next turn its continuity.
          const items = translator.takeFinishedItems();
          if (items && opts.onTurnComplete) {
            await opts.onTurnComplete(items).catch(() => undefined);
          }
          reader.cancel().catch(() => undefined);
          controller.close();
          return;
        }
        if (emitted) return;
      }
    },
    cancel(reason) {
      reader.cancel(reason).catch(() => undefined);
    },
  });
}

/** Wrap a Responses SSE upstream body as the OpenAI-shaped `Response` a vendor's
 *  `callStream` must resolve to. */
export function responsesStreamResponse(
  body: ReadableStream<Uint8Array>,
  model: string,
  hooks?: { onTurnComplete?: (items: ReadonlyArray<Record<string, unknown>>) => Promise<void> },
): Response {
  return new Response(responsesSseToChatSse(body, { model, ...hooks }), {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Transfer-Encoding': 'chunked',
    },
  });
}
