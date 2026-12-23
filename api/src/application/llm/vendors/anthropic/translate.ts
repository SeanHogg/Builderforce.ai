import { toAnthropic } from '@seanhogg/builderforce-mcp';
import { isVolatileContent } from '@seanhogg/builderforce-memory/handoff';
import { lastStableIndex } from '../../promptCaching';
import { parseToolCallArguments } from '../../toolCallArguments';
import type { VendorCallParams } from '../types';
import { anthropicRequestProfile } from './catalog';

// ---------------------------------------------------------------------------
// OpenAI chat  →  Anthropic Messages  (request translation)
// ---------------------------------------------------------------------------

export interface AnthropicBlock { type: string; [k: string]: unknown }
export interface AnthropicMessage { role: 'user' | 'assistant'; content: AnthropicBlock[] }

/** A translated block that is a loop's per-turn volatile tail (`@seanhogg/builderforce-memory/handoff`). */
function isVolatileTail(block: AnthropicBlock | undefined): block is AnthropicBlock {
  return block?.type === 'text' && isVolatileContent([block]);
}

/**
 * The history breakpoint, placed on the last STABLE block — before a
 * trailing volatile block — by the same {@link lastStableIndex} rule the OpenRouter placer
 * uses: the last message with a non-volatile block, then that message's last such block.
 * Any block type takes the marker here (tool_result included). Non-destructive: only the
 * marked message and block are cloned.
 */
export function markStableHistory(messages: AnthropicMessage[], marker: Record<string, unknown>): AnthropicMessage[] {
  const hasStableBlock = (m: AnthropicMessage) => m.content.some((b) => !isVolatileTail(b));
  const m = lastStableIndex(messages, () => false, hasStableBlock);
  if (m < 0) return [...messages];
  const blocks = messages[m]!.content;
  const b = lastStableIndex(blocks, isVolatileTail, () => true);
  const marked = { ...messages[m]!, content: blocks.map((block, i) => (i === b ? { ...block, cache_control: marker } : block)) };
  return messages.map((msg, i) => (i === m ? marked : msg));
}

/** Map an OpenAI `tools[]` entry (or an already-Anthropic-shaped one) to the
 *  Anthropic tool schema. */
function toAnthropicTool(t: unknown): Record<string, unknown> | null {
  const tool = t as { function?: { name?: string; description?: string; parameters?: unknown }; name?: string; input_schema?: unknown } | null;
  if (!tool) return null;
  const fn = tool.function;
  if (fn?.name) {
    return toAnthropic({
      name: fn.name,
      ...(fn.description ? { description: fn.description } : {}),
      inputSchema: fn.parameters ?? { type: 'object', properties: {} },
    });
  }
  // Already Anthropic-shaped (defensive — callers send OpenAI shape).
  if (tool.name) {
    return toAnthropic({ name: tool.name, inputSchema: tool.input_schema || { type: 'object', properties: {} } });
  }
  return null;
}

/** Map OpenAI `tool_choice` to Anthropic's. A model that rejects forced tool use
 *  (`forcedToolChoice: false`) gets `auto` for `required` / a named function — the
 *  tools stay available and the prompt still steers, where `any`/`tool` would 400. */
function toAnthropicToolChoice(tc: unknown, forcedToolChoice: boolean): Record<string, unknown> | undefined {
  if (tc === 'auto' || tc == null) return { type: 'auto' };
  if (tc === 'none') return { type: 'auto' }; // keep tools usable; the model self-selects
  if (!forcedToolChoice) return { type: 'auto' };
  if (tc === 'required' || tc === 'any') return { type: 'any' };
  const obj = tc as { type?: string; function?: { name?: string } };
  if (obj?.type === 'function' && obj.function?.name) return { type: 'tool', name: obj.function.name };
  return { type: 'auto' };
}

/** Convert an OpenAI `content` array part to an Anthropic content block. */
function toAnthropicContentPart(p: unknown): AnthropicBlock {
  const part = p as { type?: string; text?: string; image_url?: { url?: string } | string } | string | null;
  if (typeof part === 'string') return { type: 'text', text: part };
  if (part?.type === 'text') return { type: 'text', text: part.text ?? '' };
  if (part?.type === 'image_url') {
    const url = typeof part.image_url === 'string' ? part.image_url : part.image_url?.url ?? '';
    const dataMatch = /^data:([^;]+);base64,(.*)$/s.exec(url);
    if (dataMatch) return { type: 'image', source: { type: 'base64', media_type: dataMatch[1], data: dataMatch[2] } };
    return { type: 'image', source: { type: 'url', url } };
  }
  return { type: 'text', text: typeof part === 'object' && part !== null ? JSON.stringify(part) : String(part ?? '') };
}

export interface AnthropicRequest {
  system?: string;
  messages: AnthropicMessage[];
  tools?: Array<Record<string, unknown>>;
  tool_choice?: Record<string, unknown>;
}

/**
 * Translate the OpenAI chat request (messages + tools carried via `extraBody`)
 * into an Anthropic Messages request: extract `system`, map `tool`-role results
 * to `tool_result` blocks in a user turn, map assistant `tool_calls` to `tool_use`
 * blocks, and MERGE consecutive same-role turns (Anthropic expects one message per
 * role boundary, where OpenAI emits one tool result per message).
 */
export function toAnthropicRequest(params: VendorCallParams): AnthropicRequest {
  const extra = params.extraBody ?? {};
  const systemParts: string[] = [];
  const messages: AnthropicMessage[] = [];

  const push = (role: 'user' | 'assistant', blocks: AnthropicBlock[]) => {
    if (blocks.length === 0) return;
    const last = messages[messages.length - 1];
    if (last && last.role === role) last.content.push(...blocks);
    else messages.push({ role, content: [...blocks] });
  };

  for (const raw of params.messages) {
    const m = raw as { role?: string; content?: unknown; tool_calls?: unknown[]; tool_call_id?: string };
    const role = m.role;

    if (role === 'system') {
      if (typeof m.content === 'string') { if (m.content.trim()) systemParts.push(m.content); }
      else if (Array.isArray(m.content)) systemParts.push(m.content.map((p) => (p as { text?: string })?.text ?? '').join(''));
      continue;
    }

    if (role === 'tool') {
      const content = typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '');
      push('user', [{ type: 'tool_result', tool_use_id: m.tool_call_id ?? '', content }]);
      continue;
    }

    if (role === 'assistant') {
      const blocks: AnthropicBlock[] = [];
      if (typeof m.content === 'string') { if (m.content) blocks.push({ type: 'text', text: m.content }); }
      else if (Array.isArray(m.content)) for (const p of m.content) { const b = toAnthropicContentPart(p); if (b.type !== 'text' || b.text) blocks.push(b); }
      for (const tcRaw of m.tool_calls ?? []) {
        const tc = tcRaw as { id?: string; function?: { name?: string; arguments?: string } };
        // Arguments that never parsed (a call the run declined) replay as `{}` — toolCallArguments.ts.
        const input = parseToolCallArguments(tc.function?.arguments) ?? {};
        blocks.push({ type: 'tool_use', id: tc.id ?? '', name: tc.function?.name ?? '', input });
      }
      push('assistant', blocks);
      continue;
    }

    // user (and any other role treated as user input)
    if (typeof m.content === 'string') push('user', [{ type: 'text', text: m.content }]);
    else if (Array.isArray(m.content)) push('user', m.content.map(toAnthropicContentPart));
    else push('user', [{ type: 'text', text: String(m.content ?? '') }]);
  }

  const rawTools = Array.isArray(extra.tools) ? extra.tools : undefined;
  const tools = rawTools?.map(toAnthropicTool).filter((t): t is Record<string, unknown> => t !== null);

  return {
    ...(systemParts.filter(Boolean).length ? { system: systemParts.filter(Boolean).join('\n\n') } : {}),
    messages,
    ...(tools && tools.length ? { tools } : {}),
    ...(tools && tools.length && 'tool_choice' in extra
      ? { tool_choice: toAnthropicToolChoice(extra.tool_choice, anthropicRequestProfile(params.model).forcedToolChoice) }
      : {}),
  };
}
