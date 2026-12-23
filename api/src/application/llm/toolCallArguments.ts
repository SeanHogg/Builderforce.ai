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
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Not JSON — the very case this module exists to classify; the caller repairs it.
    return undefined;
  }
  return isPlainObject(parsed) ? parsed : undefined;
}

/** True when `raw` is already what the wire wants: a string encoding a JSON object. */
function isWireReady(raw: unknown): boolean {
  return typeof raw === 'string' && parseToolCallArguments(raw) !== undefined;
}

/** `raw` when it is a JSON-object string; an object re-encoded; anything else `{}`. */
export function toolCallArgumentsJson(raw: unknown): string {
  if (isWireReady(raw)) return raw as string;
  return isPlainObject(raw) ? JSON.stringify(raw) : EMPTY_TOOL_ARGUMENTS;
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

/** Broken calls already reported, so a cascade's N candidates report a call ONCE. */
const reportedCalls = new WeakSet<object>();

/** A broken call → its repaired copy, so the next candidate reuses it instead of re-parsing. */
const repairedCopies = new WeakMap<object, ToolCallLike>();

function repairedCopyOf(call: ToolCallLike): ToolCallLike {
  const cached = call && typeof call === 'object' ? repairedCopies.get(call) : undefined;
  if (cached) return cached;
  const repaired = { ...call, function: { ...(call?.function ?? {}), arguments: toolCallArgumentsJson(call?.function?.arguments) } };
  wireReadyCalls.add(repaired);
  if (call && typeof call === 'object') repairedCopies.set(call, repaired);
  return repaired;
}

function isCallWireReady(call: ToolCallLike): boolean {
  if (call && typeof call === 'object') {
    if (wireReadyCalls.has(call)) return true;
    if (repairedCopies.has(call)) return false; // known broken: no re-parse
  }
  const ready = isWireReady(call?.function?.arguments);
  if (ready && call && typeof call === 'object') wireReadyCalls.add(call);
  return ready;
}

/** Warn once per broken call: id and tool name only — never the arguments, which can
 *  carry file contents or secrets. */
function reportRepaired(broken: ToolCallLike[]): void {
  const fresh = broken.filter((call) => call && typeof call === 'object' && !reportedCalls.has(call));
  if (fresh.length === 0) return;
  for (const call of fresh) reportedCalls.add(call);
  reportCaughtError(new Error('replayed tool call arguments were not a JSON object; sent as {}'), {
    source: 'application/llm/toolCallArguments.ts',
    operation: 'repairToolCallArguments',
    level: 'warning',
    context: {
      calls: fresh.map((call) => ({
        id: typeof call?.['id'] === 'string' ? call['id'] : null,
        name: typeof call?.function?.name === 'string' ? call.function.name : null,
      })),
    },
  });
}

/**
 * Rewrite every assistant tool call whose `arguments` is not a JSON-object string to
 * {@link toolCallArgumentsJson}. Nothing else changes: ids, names, the message's other
 * fields and the paired `tool` result all stay as they were. A repair is reported once
 * at warning level (call id + tool name).
 */
export function repairToolCallArguments<M extends ChatMessageLike>(messages: readonly M[]): M[] {
  if (!Array.isArray(messages)) return messages as M[];
  const broken: ToolCallLike[] = [];
  const out = messages.map((m): M => {
    if (!Array.isArray(m.tool_calls) || m.tool_calls.length === 0) return m;
    let touched = false;
    const calls = m.tool_calls.map((call) => {
      if (isCallWireReady(call)) return call;
      touched = true;
      broken.push(call);
      return repairedCopyOf(call);
    });
    return touched ? ({ ...m, tool_calls: calls } as M) : m;
  });
  if (broken.length === 0) return messages as M[];
  reportRepaired(broken);
  return out;
}

/**
 * The same history for a wire whose `function.arguments` is an OBJECT, not a JSON string
 * (Ollama's native `/api/chat`). Runs {@link repairToolCallArguments} first, so a broken
 * call is reported exactly as on the string wires, then decodes each call's arguments.
 * Returns the input by reference when no message carries tool calls.
 */
export function withObjectToolCallArguments<M extends ChatMessageLike>(messages: readonly M[]): M[] {
  if (!Array.isArray(messages) || !messages.some((m) => Array.isArray(m.tool_calls) && m.tool_calls.length > 0)) {
    return messages as M[];
  }
  return repairToolCallArguments(messages).map((m): M => {
    if (!Array.isArray(m.tool_calls) || m.tool_calls.length === 0) return m;
    const calls = m.tool_calls.map((call) => ({
      ...call,
      function: { ...(call?.function ?? {}), arguments: parseToolCallArguments(call?.function?.arguments) ?? {} },
    }));
    return { ...m, tool_calls: calls } as M;
  });
}

/** Test seam: is this call object in the wire-ready cache? */
export function isCachedWireReady(call: object): boolean {
  return wireReadyCalls.has(call);
}
