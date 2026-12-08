import { anthropicCacheCounts, anthropicPromptTokens, toOpenAiUsage } from './usage';

/** Map an Anthropic `stop_reason` to an OpenAI `finish_reason`. */
export function mapStopReason(stop: unknown): string {
  switch (stop) {
    case 'tool_use': return 'tool_calls';
    case 'max_tokens': return 'length';
    default: return 'stop'; // end_turn | stop_sequence | refusal | null
  }
}

/** Build an OpenAI chat-completion object from an Anthropic Messages response, so
 *  the rest of the gateway (parser, empty-200 guard, cloud loop, SDK) is unchanged. */
export function toOpenAIResponse(raw: unknown, model: string): Record<string, unknown> {
  const r = raw as { id?: string; content?: unknown[]; stop_reason?: unknown; usage?: Record<string, unknown> } | null;
  const blocks = Array.isArray(r?.content) ? r!.content : [];
  let text = '';
  // Extended-thinking blocks ride on the OpenAI-shape message as
  // `reasoning_content` (the DeepSeek/OpenAI-compatible convention every loop
  // reads through `splitVendorReasoning`). Before this they were dropped here, which
  // is why no cloud run ever showed a reasoning path. `redacted_thinking` carries
  // no readable text and is skipped.
  const reasoning: string[] = [];
  const toolCalls: Array<Record<string, unknown>> = [];
  for (const bRaw of blocks) {
    const b = bRaw as { type?: string; text?: string; thinking?: unknown; id?: string; name?: string; input?: unknown };
    if (b?.type === 'text' && typeof b.text === 'string') text += b.text;
    else if (b?.type === 'thinking' && typeof b.thinking === 'string' && b.thinking.trim()) reasoning.push(b.thinking.trim());
    else if (b?.type === 'tool_use') {
      toolCalls.push({ id: b.id ?? '', type: 'function', function: { name: b.name ?? '', arguments: JSON.stringify(b.input ?? {}) } });
    }
  }
  const u = r?.usage ?? {};
  const cache = anthropicCacheCounts(u as Record<string, unknown>);
  const inTok = anthropicPromptTokens({ inputTokens: Number(u['input_tokens'] ?? 0) || 0, ...cache });
  const outTok = Number(u['output_tokens'] ?? 0) || 0;
  const message: Record<string, unknown> = { role: 'assistant', content: text || (toolCalls.length ? null : '') };
  if (toolCalls.length) message.tool_calls = toolCalls;
  if (reasoning.length) message.reasoning_content = reasoning.join('\n\n');
  return {
    id: r?.id ?? 'anthropic-direct',
    object: 'chat.completion',
    model,
    choices: [{ index: 0, message, finish_reason: mapStopReason(r?.stop_reason) }],
    usage: toOpenAiUsage(inTok, outTok, u['cache_read_input_tokens'], u['cache_creation_input_tokens']),
  };
}
