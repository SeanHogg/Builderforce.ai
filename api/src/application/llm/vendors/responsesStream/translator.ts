/**
 * The stateful Responses-event → chat-SSE-frame translator behind
 * `responsesSseToChatSse`. One translator per upstream body; it owns every piece of
 * per-turn state (tool slots, seen arguments, recovered calls, completed items) and is
 * fed one parsed event at a time. The stream plumbing lives in `../responsesStream`.
 */
import { pickUsage } from '../types';
import {
  UPSTREAM_EVIDENCE_FIELD, asFunctionCallItem, functionCallArguments, upstreamTurnEvidence,
} from '../responsesApi';
import {
  TERMINAL_INDEX_BASE, chunk, confidentDoomLoopTrigger, errorMessage, messageText, upstreamErrorFrames,
  type ResponsesStreamEvent,
} from './events';

export interface ResponsesTranslatorOptions {
  model: string;
}

export interface ResponsesTranslator {
  /** Translate one parsed Responses frame into zero or more chat SSE frames. */
  translate(event: ResponsesStreamEvent): string[];
  /** Whether a terminal frame (completed / incomplete / failed / loop) has been emitted. */
  isClosed(): boolean;
  /**
   * Frames owed when the upstream ends without a terminal frame — a terminated stream,
   * or the reader hangs until timeout. Empty when the stream already closed.
   */
  finishAtEof(): string[];
  /** The finished turn's items, handed over exactly once after a clean `response.completed`. */
  takeFinishedItems(): ReadonlyArray<Record<string, unknown>> | null;
}

export function createResponsesTranslator(opts: ResponsesTranslatorOptions): ResponsesTranslator {
  let responseId = `chatcmpl_${crypto.randomUUID()}`;
  let sawFirstDelta = false;
  let sawToolCall = false;
  let closed = false;
  /** Responses numbers its output items globally; chat numbers tool_calls from 0. */
  const toolSlotByOutputIndex = new Map<number, number>();
  /** Slots whose arguments already arrived as deltas, so a `.done` frame restating the
   *  whole string is not appended a second time. */
  const argsSeen = new Set<number>();
  /** Slots whose COMPLETE arguments arrived on the frame that opened them, so a delta
   *  restating them is not appended a second time. */
  const argsWhole = new Set<number>();
  /** Ids (`call_id` and item `id`) of every call already opened, so the terminal output
   *  can tell which of its calls never streamed. */
  const openedCallIds = new Set<string>();
  /** Slot lookup by item id — argument deltas may carry `item_id` instead of `output_index`. */
  const toolSlotByItemId = new Map<string, number>();
  /** Whether any visible text streamed, so text only the terminal output carries is
   *  emitted once and never twice. */
  let sawText = false;
  /** Calls rebuilt from the terminal output — reported in the upstream evidence. */
  let recoveredCalls = 0;
  /** Reasoning and function-call items as the stream completed them, in output order. */
  const completedItems: Array<Record<string, unknown>> = [];
  /** Every item the stream finished, of any type — the evidence when the terminal frame
   *  carries no output list. */
  const streamedItems: Array<Record<string, unknown>> = [];
  /** Set by a clean `response.completed`: the turn's items, owed to `onTurnComplete`. */
  let finishedItems: ReadonlyArray<Record<string, unknown>> | null = null;

  /**
   * Open a chat tool_call slot for a Responses function_call item, with its arguments
   * when the item already carries them. xAI documents that a streamed call "is returned
   * in whole in a single chunk, not streamed across chunks"; reading only the id and name
   * here left such a call with empty arguments unless a later frame restated them.
   */
  function openToolCall(outputIndex: number, raw: unknown): string[] {
    const item = asFunctionCallItem(raw);
    if (!item) return [];
    const slot = toolSlotByOutputIndex.size;
    toolSlotByOutputIndex.set(outputIndex, slot);
    sawToolCall = true;
    for (const id of [item.call_id, item.id]) {
      if (!id) continue;
      openedCallIds.add(id);
      toolSlotByItemId.set(id, slot);
    }
    const toolCall = {
      index: slot,
      id: item.call_id ?? item.id ?? `call_${slot}`,
      type: 'function',
      function: { name: item.name, arguments: '' },
    };
    const delta: Record<string, unknown> = sawFirstDelta
      ? { tool_calls: [toolCall] }
      : { role: 'assistant', content: '', tool_calls: [toolCall] };
    sawFirstDelta = true;
    const frames = [chunk(responseId, opts.model, { choices: [{ index: 0, delta, finish_reason: null }] })];
    if (item.arguments !== '') {
      argsSeen.add(slot);
      argsWhole.add(slot);
      frames.push(argumentsChunk(slot, item.arguments));
    }
    return frames;
  }

  /** Slot for an arguments frame: `output_index` first, then `item_id`, then the sole open slot. */
  function resolveSlot(event: ResponsesStreamEvent): number | undefined {
    if (typeof event.output_index === 'number' && toolSlotByOutputIndex.has(event.output_index)) {
      return toolSlotByOutputIndex.get(event.output_index);
    }
    if (typeof event.item_id === 'string' && toolSlotByItemId.has(event.item_id)) {
      return toolSlotByItemId.get(event.item_id);
    }
    if (toolSlotByOutputIndex.size === 1) return toolSlotByOutputIndex.values().next().value;
    return undefined;
  }

  /** Argument text from a delta / done frame — string, `{arguments}`, `{text}`, or an object. */
  function argumentText(value: unknown): string | undefined {
    if (typeof value === 'string' && value !== '') return value;
    if (value && typeof value === 'object') {
      const obj = value as { arguments?: unknown; text?: unknown };
      if (typeof obj.arguments === 'string' && obj.arguments !== '') return obj.arguments;
      if (typeof obj.text === 'string' && obj.text !== '') return obj.text;
    }
    const encoded = functionCallArguments(value);
    return encoded && encoded !== '{}' ? encoded : undefined;
  }

  /**
   * SuperGrok has mixed OpenAI chat-completions chunks onto a Responses SSE
   * (`choices[0].delta.tool_calls` with no `type`). Without this, those calls
   * vanish unless `response.completed.output` restates them.
   */
  function translateChatDelta(event: ResponsesStreamEvent): string[] {
    const choice = event.choices?.[0];
    const delta = choice?.delta;
    if (!delta || typeof delta !== 'object') return [];
    const frames: string[] = [];
    if (typeof delta['content'] === 'string' && delta['content'] !== '') frames.push(textChunk(delta['content'] as string));
    const tcs = delta['tool_calls'];
    if (!Array.isArray(tcs)) return frames;
    for (const raw of tcs) {
      const tc = raw as { index?: number; id?: string; function?: { name?: string; arguments?: unknown } };
      const outputIndex = typeof tc.index === 'number' ? tc.index : toolSlotByOutputIndex.size;
      if (tc.id && !openedCallIds.has(tc.id)) {
        frames.push(...openToolCall(outputIndex, {
          type: 'function_call', call_id: tc.id, name: tc.function?.name, arguments: tc.function?.arguments,
        }));
        continue;
      }
      const slot = (typeof tc.index === 'number' ? toolSlotByOutputIndex.get(tc.index) : undefined)
        ?? (tc.id ? toolSlotByItemId.get(tc.id) : undefined);
      const args = argumentText(tc.function?.arguments);
      if (slot !== undefined && args && !argsWhole.has(slot)) {
        argsSeen.add(slot);
        frames.push(argumentsChunk(slot, args));
      }
    }
    return frames;
  }

  /** A visible-text chunk; the first one of the turn also carries the assistant role. */
  function textChunk(text: string): string {
    const delta: Record<string, unknown> = sawFirstDelta ? { content: text } : { role: 'assistant', content: text };
    sawFirstDelta = true;
    sawText = true;
    return chunk(responseId, opts.model, { choices: [{ index: 0, delta, finish_reason: null }] });
  }

  /**
   * Whatever the terminal output list carries that the stream never announced: a
   * function call no `output_item` frame opened, and text no delta streamed. Without
   * this, a backend that puts a call only in `response.completed` hands the loop a turn
   * with ZERO tool calls while the call sits in the payload — indistinguishable, from the
   * client, from a model that would not call tools.
   */
  function recoverFromTerminalOutput(output: ReadonlyArray<Record<string, unknown>>): string[] {
    const frames: string[] = [];
    if (!sawText) {
      const text = output.filter((item) => item['type'] === 'message').map(messageText).join('');
      if (text) frames.push(textChunk(text));
    }
    output.forEach((raw, index) => {
      const item = asFunctionCallItem(raw);
      if (!item) return;
      const ids = [item.call_id, item.id].filter((id): id is string => !!id);
      if (ids.length > 0 ? ids.some((id) => openedCallIds.has(id)) : toolSlotByOutputIndex.has(index)) return;
      frames.push(...openToolCall(TERMINAL_INDEX_BASE + index, item));
      recoveredCalls += 1;
    });
    return frames;
  }

  function argumentsChunk(slot: number, args: string): string {
    return chunk(responseId, opts.model, {
      choices: [{ index: 0, delta: { tool_calls: [{ index: slot, function: { arguments: args } }] }, finish_reason: null }],
    });
  }

  function translate(event: ResponsesStreamEvent): string[] {
    const model = opts.model;
    switch (event.type) {
      case 'response.created':
        if (event.response?.id) responseId = event.response.id;
        return [];

      case 'response.output_text.delta': {
        if (typeof event.delta !== 'string' || event.delta === '') return [];
        return [textChunk(event.delta)];
      }

      case 'response.output_item.added': {
        if (!asFunctionCallItem(event.item)) return [];
        const outputIndex = typeof event.output_index === 'number' ? event.output_index : toolSlotByOutputIndex.size;
        return openToolCall(outputIndex, event.item);
      }

      case 'response.function_call_arguments.delta': {
        const delta = argumentText(event.delta);
        if (!delta) return [];
        const slot = resolveSlot(event);
        if (slot === undefined || argsWhole.has(slot)) return [];
        argsSeen.add(slot);
        return [argumentsChunk(slot, delta)];
      }

      // A backend may deliver a call's arguments WHOLE — on `function_call_arguments.done`
      // or on the finished `output_item.done` — without ever streaming deltas. Reading
      // only the deltas turned such a call into empty arguments, which fail every required
      // parameter; five in a row trip the loop's failure breaker and the run ends mid-task.
      case 'response.function_call_arguments.done':
      case 'response.output_item.done': {
        const isItem = event.type === 'response.output_item.done';
        if (isItem && event.item) streamedItems.push(event.item as unknown as Record<string, unknown>);
        if (isItem && (event.item?.type === 'reasoning' || asFunctionCallItem(event.item))) {
          completedItems.push(event.item as unknown as Record<string, unknown>);
        }
        if (isItem && !asFunctionCallItem(event.item)) return [];
        const outputIndex = typeof event.output_index === 'number' ? event.output_index : 0;
        const frames: string[] = [];
        let slot = resolveSlot(event) ?? toolSlotByOutputIndex.get(outputIndex);
        if (slot === undefined) {
          // Only a finished ITEM carries the name needed to open a call never announced.
          if (!isItem || !event.item) return [];
          frames.push(...openToolCall(outputIndex, event.item));
          slot = toolSlotByOutputIndex.get(outputIndex)!;
        }
        const args = argumentText(isItem ? event.item?.arguments : event.arguments)
          ?? (isItem ? asFunctionCallItem(event.item)?.arguments || undefined : undefined);
        if (slot !== undefined && !argsSeen.has(slot) && args) {
          argsSeen.add(slot);
          frames.push(argumentsChunk(slot, args));
        }
        return frames;
      }

      // `incomplete` is "stopped at the output cap" — and a reasoning model's thinking
      // tokens count against that cap. Reporting it as a clean `stop` made a truncated
      // turn indistinguishable from a finished one; `length` is the finish reason every
      // consumer already reads as "cut off".
      case 'response.completed':
      case 'response.incomplete': {
        if (closed) return [];
        closed = true;
        const output = Array.isArray(event.response?.output) ? event.response!.output as Array<Record<string, unknown>> : null;
        const frames: string[] = [];
        if (event.type === 'response.completed') {
          finishedItems = output ?? completedItems;
        }
        // Recover on both completed and incomplete — a cap-cut turn can still
        // carry function_calls only in the terminal output list.
        if (output) frames.push(...recoverFromTerminalOutput(output));
        const finish = event.type === 'response.incomplete' ? 'length' : sawToolCall ? 'tool_calls' : 'stop';
        frames.push(chunk(responseId, model, {
          choices: [{ index: 0, delta: {}, finish_reason: finish }],
          // What the vendor actually returned, counted before translation — see
          // `UpstreamTurnEvidence`. The terminal list is authoritative; without one,
          // the items the stream finished stand in for it.
          [UPSTREAM_EVIDENCE_FIELD]: upstreamTurnEvidence(output ?? streamedItems, recoveredCalls),
        }));
        // Token counts ride their own trailing chunk, mirroring OpenAI's
        // `include_usage` behaviour — the only shape `readUsage` reads.
        const usage = pickUsage(event.response?.usage);
        if (usage && Object.keys(usage).length > 0) {
          frames.push(chunk(responseId, model, { choices: [], usage }));
        }
        frames.push('data: [DONE]\n\n');
        return frames;
      }

      case 'response.failed':
      case 'error': {
        if (closed) return [];
        closed = true;
        return upstreamErrorFrames(errorMessage(event));
      }

      // xAI's server-side loop detector, opted into by the xai-oauth vendor's
      // `x-grok-doom-loop-check` header. A confident loop ends the stream as a failure —
      // the caller routes the turn to another model — rather than forwarding minutes of a
      // model talking to itself. Anything less is ignored.
      case 'response.doom_loop_check': {
        const trigger = confidentDoomLoopTrigger(event);
        if (!trigger || closed) return [];
        closed = true;
        return upstreamErrorFrames(`the model got stuck in a loop (xAI doom-loop check: ${trigger})`);
      }

      default:
        return translateChatDelta(event);
    }
  }

  return {
    translate,
    isClosed: () => closed,
    finishAtEof() {
      if (closed) return [];
      closed = true;
      return [
        chunk(responseId, opts.model, {
          choices: [{ index: 0, delta: {}, finish_reason: sawToolCall ? 'tool_calls' : 'stop' }],
        }),
        'data: [DONE]\n\n',
      ];
    },
    takeFinishedItems() {
      const items = finishedItems;
      finishedItems = null;
      return items;
    },
  };
}
