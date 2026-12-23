/**
 * TOOL-CALL ARGUMENTS IN HISTORY — the ONE rule for what an assistant `tool_call`'s
 * `function.arguments` may look like when a conversation is replayed to a vendor.
 *
 * A model sometimes emits arguments that are not JSON (an unescaped newline in a 12 KB
 * file write, a call cut off at the output ceiling). The run loop declines to execute
 * such a call and answers it with a "not executed, re-issue with valid JSON" tool
 * result — but the assistant turn keeps the RAW broken string, and it is replayed on
 * every later turn. Strict upstreams validate `function.arguments` as JSON and 400 the
 * whole request, so one malformed call poisoned every following turn of the run
 * (OpenRouter `nvidia/nemotron-3-ultra-550b-a55b:free` after the 2026-12-22 Canvas
 * malformed `canvas_write_build_file`).
 *
 * No upstream can use non-JSON arguments, so the repair applies to EVERY vendor, not
 * only the strict-decoder set: the call's arguments go out as `{}` and its paired tool
 * result (which says why it was not run) is left untouched, so the model still sees
 * what went wrong. `""` → `{}` is the same rule (an empty no-argument call).
 *
 * Never mutates its input; returns the input array by reference when nothing needed
 * fixing. Wire-ready call objects are remembered (a WeakSet) so a cascade does not
 * re-parse the same history per candidate, and a repair is reported once (warning).
 */

import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { ChatMessageLike } from './messageShapeSanitizer';

/** The arguments sent in place of ones that do not encode a JSON object. */
export const EMPTY_TOOL_ARGUMENTS = '{}';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The JSON object a tool call's `arguments` encodes, or `undefined` when it encodes none
 * (not a string, not JSON, or JSON that is not an object). An already-parsed object is
 * returned as is. `undefined` IS the report: every caller substitutes `{}` for it.
 */
export function parseToolCallArguments(raw: unknown): Record<string, unknown> | undefined {
  if (isPlainObject(raw)) return raw;
  if (typeof raw !== 'string' || raw.trim() === '') return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isPlainObject(parsed) ? parsed : undefined;
  } catch {
    // Not JSON — the very case this module exists to classify; the caller repairs it.
    return undefined;
  }
}

/** True when `raw` is already what the wire wants: a string encoding a JSON object. */
const isWireReady = (raw: unknown): raw is string => typeof raw === 'string' && parseToolCallArguments(raw) !== undefined;

/** `raw` when it is a JSON-object string; an object re-encoded; anything else `{}`. */
export function toolCallArgumentsJson(raw: unknown): string {
  return isWireReady(raw) ? raw : isPlainObject(raw) ? JSON.stringify(raw) : EMPTY_TOOL_ARGUMENTS;
}

type ToolCallLike = NonNullable<ChatMessageLike['tool_calls']>[number];

/**
 * Tool-call OBJECTS already known to be wire-ready. One history is rebuilt for every
 * cascade candidate, and twice for a strict model (here, then the shape sanitizer), so
 * without this every turn would re-parse every replayed call — including multi-KB file
 * writes — on every attempt. Keyed by object identity, held weakly, so it never pins a
 * request's history. Assumes a call object is not mutated in place after it is sent,
 * which is how every history in this gateway is handled (calls are rebuilt, never edited).
 */
const wireReadyCalls = new WeakSet<object>();

/** A broken call → its repaired copy, so the next candidate reuses it instead of re-parsing (and a call is reported ONCE:
 *  when its copy is first made). */
const repairedCopies = new WeakMap<object, ToolCallLike>();

/** Wire-ready, remembered by identity; a known-broken call is never re-parsed. Something that is not a call object is
 *  left as it is. */
function isCallWireReady(call: ToolCallLike): boolean {
  if (!call || typeof call !== 'object' || wireReadyCalls.has(call)) return true;
  if (repairedCopies.has(call) || !isWireReady(call.function?.arguments)) return false;
  wireReadyCalls.add(call);
  return true;
}

/** The call's repaired copy; a call repaired for the first time is added to `fresh` (to be reported). */
function repairedCopyOf(call: ToolCallLike, fresh: ToolCallLike[]): ToolCallLike {
  let repaired = repairedCopies.get(call);
  if (!repaired) {
    fresh.push(call);
    repaired = { ...call, function: { ...call.function, arguments: toolCallArgumentsJson(call.function?.arguments) } };
    wireReadyCalls.add(repaired);
    repairedCopies.set(call, repaired);
  }
  return repaired;
}

/**
 * Rewrite every assistant tool call whose `arguments` is not a JSON-object string to
 * {@link toolCallArgumentsJson}. Nothing else changes: ids, names, the message's other
 * fields and the paired `tool` result all stay as they were. A repair is reported once
 * at warning level (call id + tool name only — never the arguments, which can carry file
 * contents or secrets).
 */
export function repairToolCallArguments<M extends ChatMessageLike>(messages: readonly M[]): M[] {
  if (!Array.isArray(messages)) return messages as M[];
  const fresh: ToolCallLike[] = [];
  let changed = false;
  const out = messages.map((m): M => {
    const toolCalls: readonly ToolCallLike[] | undefined = m.tool_calls;
    if (!Array.isArray(toolCalls) || toolCalls.every(isCallWireReady)) return m;
    changed = true;
    return { ...m, tool_calls: toolCalls.map((call: ToolCallLike) => (isCallWireReady(call) ? call : repairedCopyOf(call, fresh))) } as M;
  });
  if (fresh.length > 0) {
    reportCaughtError(new Error('replayed tool call arguments were not a JSON object; sent as {}'), {
      source: 'application/llm/toolCallArguments.ts', operation: 'repairToolCallArguments', level: 'warning',
      context: { calls: fresh.map((call) => ({ id: typeof call['id'] === 'string' ? call['id'] : null, name: typeof call.function?.name === 'string' ? call.function.name : null })) },
    });
  }
  return changed ? out : (messages as M[]);
}

/**
 * The same history for a wire whose `function.arguments` is an OBJECT, not a JSON string
 * (Ollama's native `/api/chat`). Runs {@link repairToolCallArguments} first, so a broken
 * call is reported exactly as on the string wires, then decodes each call's arguments.
 * Returns the input by reference when no message carries tool calls.
 */
export function withObjectToolCallArguments<M extends ChatMessageLike>(messages: readonly M[]): M[] {
  const hasCalls = (m: M) => Array.isArray(m.tool_calls) && m.tool_calls.length > 0;
  if (!Array.isArray(messages) || !messages.some(hasCalls)) return messages as M[];
  return repairToolCallArguments(messages).map((m): M => (!hasCalls(m) ? m : {
    ...m,
    tool_calls: (m.tool_calls as ToolCallLike[]).map((call) => ({ ...call, function: { ...call?.function, arguments: parseToolCallArguments(call?.function?.arguments) ?? {} } })),
  } as M));
}

/** Test seam: is this call object in the wire-ready cache? */
export function isCachedWireReady(call: object): boolean {
  return wireReadyCalls.has(call);
}
