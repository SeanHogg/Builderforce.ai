import { reportCaughtError } from '../../../observability/caughtErrorReporter';
import { createSseJsonReader } from '../../sseJsonFrames';
import { mapStopReason } from './response';
import { anthropicCacheCounts, anthropicPromptTokens, toOpenAiUsage } from './usage';

// ---------------------------------------------------------------------------
// Streaming translation: Anthropic Messages SSE → OpenAI chat.completion.chunk SSE
// ---------------------------------------------------------------------------

/** Cross-event streaming state (mutated as events arrive). */
export interface AnthropicStreamState {
  id: string;
  model: string;
  sentRole: boolean;
  toolIdxByBlock: Map<number, number>;
  nextToolIdx: number;
  finishReason: string;
  inputTokens: number;
  outputTokens: number;
  /** Prompt-cache counts from `message_start` — absent when the upstream reported none. */
  cacheReadTokens?: number;
  cacheCreationTokens?: number;
}

export function newAnthropicStreamState(model: string): AnthropicStreamState {
  return {
    id: 'chatcmpl-anthropic', model, sentRole: false,
    toolIdxByBlock: new Map(), nextToolIdx: 0, finishReason: 'stop',
    inputTokens: 0, outputTokens: 0,
  };
}

/**
 * Translate ONE Anthropic Messages SSE event → zero or more OpenAI
 * `chat.completion.chunk` objects, mutating `st` for cross-event bookkeeping (role
 * once, tool-block → tool_calls index, stop reason, token usage). Pure and
 * unit-tested (`anthropic.stream.test.ts`) so the streaming translation is verified
 * without a live Anthropic endpoint. Mapping:
 *   message_start            → capture input tokens
 *   content_block_start(tool)→ tool_calls delta {index,id,name,arguments:''}
 *   content_block_delta      → text_delta → {content}; input_json_delta → {tool_calls[].function.arguments}
 *   message_delta            → capture stop_reason + output tokens
 *   message_stop             → final finish_reason chunk + a usage-only chunk
 */
export function anthropicEventToOpenAiChunks(
  ev: Record<string, unknown>,
  st: AnthropicStreamState,
): Array<Record<string, unknown>> {
  const type = ev?.type as string | undefined;
  const out: Array<Record<string, unknown>> = [];
  const mk = (delta: Record<string, unknown>, finish: string | null = null): Record<string, unknown> => {
    const d = st.sentRole ? delta : { role: 'assistant', ...delta };
    st.sentRole = true;
    return { id: st.id, object: 'chat.completion.chunk', model: st.model, choices: [{ index: 0, delta: d, finish_reason: finish }] };
  };
  switch (type) {
    case 'message_start': {
      const usage = (ev.message as { usage?: Record<string, unknown> & { input_tokens?: number } } | undefined)?.usage;
      if (usage?.input_tokens != null) st.inputTokens = usage.input_tokens;
      Object.assign(st, anthropicCacheCounts(usage));
      break;
    }
    case 'content_block_start': {
      const cb = ev.content_block as { type?: string; id?: string; name?: string } | undefined;
      if (cb?.type === 'tool_use') {
        const oi = st.nextToolIdx++;
        st.toolIdxByBlock.set(ev.index as number, oi);
        out.push(mk({ tool_calls: [{ index: oi, id: cb.id ?? '', type: 'function', function: { name: cb.name ?? '', arguments: '' } }] }));
      }
      break;
    }
    case 'content_block_delta': {
      const delta = ev.delta as { type?: string; text?: string; partial_json?: string } | undefined;
      if (delta?.type === 'text_delta' && delta.text) {
        out.push(mk({ content: delta.text }));
      } else if (delta?.type === 'input_json_delta') {
        const oi = st.toolIdxByBlock.get(ev.index as number) ?? 0;
        out.push(mk({ tool_calls: [{ index: oi, function: { arguments: delta.partial_json ?? '' } }] }));
      }
      break;
    }
    case 'message_delta': {
      const delta = ev.delta as { stop_reason?: unknown } | undefined;
      if (delta?.stop_reason) st.finishReason = mapStopReason(delta.stop_reason);
      const usage = ev.usage as { output_tokens?: number } | undefined;
      if (usage?.output_tokens != null) st.outputTokens = usage.output_tokens;
      break;
    }
    case 'message_stop': {
      out.push(mk({}, st.finishReason));
      out.push({
        id: st.id, object: 'chat.completion.chunk', model: st.model, choices: [],
        usage: toOpenAiUsage(anthropicPromptTokens(st), st.outputTokens, st.cacheReadTokens, st.cacheCreationTokens),
      });
      break;
    }
    // 'ping' / 'content_block_stop' → nothing; 'error' handled by the wrapper.
  }
  return out;
}

/** Wrap an Anthropic SSE body in a ReadableStream that emits OpenAI SSE frames. */
export function streamAnthropicToOpenAi(body: ReadableStream<Uint8Array>, model: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = body.getReader();
  const state = newAnthropicStreamState(model);
  const sse = createSseJsonReader();
  const frame = (obj: Record<string, unknown>) => encoder.encode(`data: ${JSON.stringify(obj)}\n\n`);
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
          return;
        }
        let emitted = false;
        for (const { json } of sse.push(decoder.decode(value, { stream: true }))) {
          if (json === null || typeof json !== 'object') continue;
          const ev = json as Record<string, unknown>;
          if ((ev.type as string) === 'error') {
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            controller.close();
            return;
          }
          for (const chunk of anthropicEventToOpenAiChunks(ev, state)) {
            controller.enqueue(frame(chunk));
            emitted = true;
          }
        }
        if (emitted) return; // yield to the consumer; pull() is called again for more
      }
    },
    cancel() { reader.cancel().catch((error) => { /* ignore */
      reportCaughtError(error, { source: "application/llm/vendors/anthropic.ts", operation: "cancel" });
    }); },
  });
}
