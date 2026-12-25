/**
 * The Brain's MODEL PORT (PRD 35 §3.2 `ModelTransport`).
 *
 * `BrainStreamFn` is the surface's one way to a model: the gateway, or — behind the same
 * function — the local-first transport (`localFirstTransport.ts`: the on-device model first,
 * then the cloud) and the XML tool-call lifting (`xmlToolCalls.ts`) that turns a dialect's
 * call markup back into structured calls. This wraps that function as the agent's port:
 * it translates the agent's request into the stream's options, passes the streamed deltas to
 * the surface's live view, and translates the result back. It decides nothing about WHICH
 * model or WHAT to offer — those are the agent's (`policy/model`, `policy/tools`). WHEN a failed
 * request is retried is the agent's model policy too (`recoverFailure`): the transport never re-asks. A failure it can classify
 * reaches the agent as a `ModelTransportFailure` (`transportFailure.ts`, made by the turn session) and the agent decides whether the
 * run retries on another model or the turn is lost.
 * The turn's `max_tokens` is the surface's Effort (`TurnSession.maxTokens`), not the policy's role cap.
 *
 * Also answers the one question the agent asks of a transport: `window(model)` — the model's context
 * window from what the host already knows (its gateway catalog, the local rows it holds, the shipped local catalog), sync;
 * `undefined` keeps today's caps. The host's BYO health check (PRD 35 E7) is not asked here: the
 * preamble ran it before turn 1 and the run's preflight module only reports its verdict
 * (`preflightRecorded.ts`).
 */

import { replayTextOf } from '@builderforce/agent-loop';
import { isVolatileContent, volatileTail } from '@seanhogg/builderforce-memory/handoff';
import { rowMemo, samplingFields, type ModelCompletion, type ModelRequest, type ModelTransport, type RunMessage } from '@builderforce/agent-run';
import { streamWithCatalog } from '../streamChatCompletion';
import type { ChatCompletionMessage, CompletionMetadata, StreamChatOptions, StreamChatResult, StreamHandlers } from '../streamChatCompletion';
import { completionInterruption } from '../finishReason';
import { withImages } from './runMessages';
import { turnPriceMc } from '../localChat/turnCost';
import type { BrainStreamFn } from '../runStore/runTypes';
import { heldContextWindow, type RunWindowSources } from '../windowFit/modelWindow';

/** What the surface fixes for every call of the run (the request's own routing choices). */
export type BrainCallDefaults = Partial<
  Pick<StreamChatOptions, 'routingMode' | 'modelStrict' | 'reasoning' | 'metadata' | 'role' | 'prompt_cache_key' | 'conversationKey'>
>;

/**
 * One turn's session with the surface's live view and record: the stream's handlers, the call's extra metadata, the window
 * fit the request passes through, and what the turn leaves when it completes or fails. The surface builds it per request
 * (`brainTurn.ts` over the run cell); the transport only calls it.
 */
export interface TurnSession {
  handlers: StreamHandlers;
  /** The metadata THIS attempt carries: the call's memory effect rides the first one only (`stampOncePerCall`). */
  metadata?(): CompletionMetadata;
  /**
   * The sections of the request's trailing volatile row, when the surface says what that row holds (the coder re-ask carries the
   * run's record and none of the turn's forced brief). Empty ⇒ no tail row at all. Absent ⇒ the request's own tail stands.
   */
  tail?: readonly string[];
  /** The `tool_choice` this request asks for, when the surface fixes it for every request of the turn (a re-ask keeps the turn's). Absent ⇒ the request's. */
  toolChoice?: 'auto' | 'required';
  /** The turn's `max_tokens`: the Effort ceiling, raised for a turn that can call tools. The surface owns it outright (the policy's role cap never reaches the wire). */
  maxTokens: number | undefined;
  /** Pack the wire messages for the serving model's window. */
  fit?(messages: ChatCompletionMessage[], model: string | undefined): Promise<ChatCompletionMessage[]>;
  /** The call's per-conversation routing keys. */
  call?: BrainCallDefaults;
  /** Run the stream inside the surface's live-turn window (the serving model is recorded while it is open). */
  around?<T>(stream: () => Promise<T>): Promise<T>;
  /** The turn answered (it is kept - recorded - only once the agent goes on with it). */
  completed(result: StreamChatResult): Promise<void> | void;
  /**
   * The request failed: hand back the error to throw. A provider failure the run's model policy may route around comes back as a
   * `ModelTransportFailure` the agent decides on (its record waits for that decision); any other failure is recorded now and rethrown as it is.
   */
  failed(error: unknown): unknown;
}

export interface TurnObserver {
  open(request: ModelRequest): TurnSession;
}

export interface BrainModelTransportDeps {
  /** The surface's live view and record of each turn (`brainTurn.ts`). */
  turn: TurnObserver;
  /** The surface's streaming completion — gateway, local-first and XML lifting behind it. */
  stream: BrainStreamFn;
  /** Model spellings for the run-generated, volatile tail. */
  mapTailSection?: (section: string) => string;
  /** Per-call routing the request fixed for the whole run. */
  call?: BrainCallDefaults;
  /** What the host knows about model windows, SYNCHRONOUSLY — its gateway catalog and the local rows it holds
   *  (a declared runtime's, e.g. Kimi Code's `max_context_size`). The async probes stay the window fit's. */
  windows?: Pick<RunWindowSources, 'cloud' | 'models'>;
}

/** The agent's transcript row in the stream's wire shape. */
export function toStreamMessage(message: RunMessage): ChatCompletionMessage {
  if (message.role === 'tool') {
    return { role: 'tool', content: message.content, ...(message.toolCallId ? { tool_call_id: message.toolCallId } : {}) };
  }
  if (message.role === 'assistant' && message.toolCalls && message.toolCalls.length > 0) {
    return {
      role: 'assistant',
      content: message.content,
      // A call with no arguments is `{}`, as the loop's codec writes it: an empty string is not JSON, and strict vendors refuse it.
      tool_calls: message.toolCalls.map((call) => ({ id: call.id, type: 'function' as const, function: { name: call.name, arguments: call.arguments?.trim() ? call.arguments : '{}' } })),
    };
  }
  return { role: message.role, content: message.role === 'user' ? withImages(message.content, message.parts) : message.content };
}

/** `messages` with its trailing volatile row replaced by the one `sections` make (or dropped, when they make none). */
function withTail(messages: ChatCompletionMessage[], sections: readonly string[] | undefined): ChatCompletionMessage[] {
  if (!sections) return messages;
  const last = messages[messages.length - 1];
  const history = last && last.role === 'user' && isVolatileContent(last.content) ? messages.slice(0, -1) : messages;
  const tail = volatileTail(sections);
  return tail ? [...history, tail] : history;
}

/** Built on first use, not at import: a test that replaces `@builderforce/agent-run` wholesale can still import this module. */
let wired: ((message: RunMessage) => ChatCompletionMessage) | undefined;

/**
 * A row's wire shape, the SAME object every request while the row is unchanged: kept per row while every field `toStreamMessage`
 * reads is the same value (the agent's one `rowMemo`). The window fit's memo of its last pack (`windowFit/packMemo.ts`) recognises
 * the history a pack was made from by object identity (the Brain's own transcript IS its wire rows); rows rebuilt per request would
 * re-pack and re-summarise a small-window model every turn.
 */
export function wireRowOf(message: RunMessage): ChatCompletionMessage {
  wired ??= rowMemo<RunMessage, ChatCompletionMessage>(
    (r, k) => r.role === k.role && r.content === k.content && r.parts === k.parts && r.toolCalls === k.toolCalls && r.toolCallId === k.toolCallId,
    toStreamMessage,
  );
  return wired(message);
}

// Some models paste literal line breaks and tabs into JSON strings containing
// source code. Escape only those characters. Never infer missing delimiters,
// patch truncated writes, or change the validation policy for other tools.
function fileCallArgs(name: string, args: string): string {
  if (name !== 'canvas_write_build_file' && name !== 'canvas_edit_build_file') return args;
  if (!/[\r\n\t]/.test(args)) return args;
  let quoted = false;
  return args.replace(/\\[\s\S]|"|[\r\n\t]/g, (token) => {
    if (token === '"') quoted = !quoted;
    if (!quoted) return token;
    if (token === '\n') return '\\n';
    if (token === '\r') return '\\r';
    if (token === '\t') return '\\t';
    return token;
  });
}

/** The stream's result in the agent's completion shape. */
export function toCompletion(result: StreamChatResult, requested?: string): ModelCompletion {
  const interruption = completionInterruption(result);
  const usage = result.usage;
  const pricedMc = turnPriceMc(result, requested);
  return {
    // The turn as the model is shown it again: the reply, else its reasoning as plain text - never the tags (`replayTextOf`).
    content: replayTextOf(result.text),
    // The call's arguments stay the RAW JSON string — the kernel parses them, and a
    // malformed one is the kernel's to report.
    toolCalls: result.toolCalls.map((call) => ({ id: call.id, name: call.name, arguments: call.args })),
    ...(usage || pricedMc !== undefined
      ? {
          usage: {
            // What the turn is worth on the device (the run's USD cap reads it); absent when it has no known price.
            ...(pricedMc !== undefined ? { pricedMc } : {}),
            ...(usage?.prompt !== undefined ? { inputTokens: usage.prompt } : {}),
            ...(usage?.completion !== undefined ? { outputTokens: usage.completion } : {}),
            ...(usage?.cacheRead !== undefined ? { cacheReadTokens: usage.cacheRead } : {}),
          },
        }
      : {}),
    ...(result.resolvedModel ? { model: result.resolvedModel } : {}),
    // A cut-off turn is told apart from a finished one by the vendor's finish reason, or by its tokens reaching the gateway's ceiling (`finishReason.ts`).
    ...(interruption ? { interrupted: interruption } : {}),
    // The kernel's `run.retry` step names the vendor's reason for the cut-off.
    ...(interruption && result.finishReason ? { finishReason: result.finishReason } : {}),
    // An on-device engine's compute use: the kernel records it on the turn's request span (`measureModelRequest`).
    ...(result.compute ? { compute: result.compute } : {}),
  };
}

/** Build the Brain's `ModelTransport` over its streaming function. */
export function brainModelTransport(deps: BrainModelTransportDeps): ModelTransport {
  const { turn, stream, call, windows, mapTailSection } = deps;
  return {
    async complete(request: ModelRequest, signal?: AbortSignal): Promise<ModelCompletion> {
      // A Stop that landed while the turn was being prepared (a fold) ends it before anything is opened.
      if (signal?.aborted) throw new Error('run stopped');
      const tools = request.tools && request.tools.length > 0 ? request.tools : undefined;
      const session = turn.open(request);
      /** One request to the stream: the window fit, then the stream, inside the live-turn window. */
      const attempt = async (req: ModelRequest): Promise<StreamChatResult> => {
        const tail = mapTailSection ? session.tail?.map(mapTailSection) : session.tail;
        const wire = withTail(req.messages.map(wireRowOf), tail);
        const messages = session.fit ? await session.fit(wire, req.model) : wire;
        const maxTokens = session.maxTokens;
        const ask = () => streamWithCatalog(stream,
          {
            ...call,
            ...session.call,
            messages,
            ...(session.metadata ? { metadata: session.metadata() } : {}),
            ...(tools ? { tool_choice: session.toolChoice ?? req.toolChoice ?? ('auto' as const) } : {}),
            ...(req.model ? { model: req.model } : {}),
            ...(req.strict !== undefined ? { modelStrict: req.strict } : {}),
            ...(req.role ? { role: req.role } : {}),
            // The model policy's sampling for the turn (D4); the stream drops it for a `providerSampling` runtime.
            ...samplingFields(req.sampling),
            ...(req.excludeModels && req.excludeModels.length > 0 ? { excludeModels: [...req.excludeModels] } : {}),
            ...(maxTokens !== undefined ? { maxTokens } : {}),
            ...(signal ? { signal } : {}),
          },
          tools, session.handlers,
        );
        return session.around ? session.around(ask) : ask();
      };
      let result: StreamChatResult;
      try {
        result = await attempt(request);
      } catch (e) {
        // A Stop rejects the stream: that is the run's, not a failed turn.
        if (signal?.aborted) throw e;
        // Whether the failure is routed around is the agent's decision (`recoverFailure`), never the transport's: no re-ask here.
        throw session.failed(e);
      }
      // Keep the recorded turn and the dispatched arguments identical.
      result = { ...result, toolCalls: result.toolCalls.map((call) => {
        const args = fileCallArgs(call.name, call.args);
        return args === call.args ? call : { ...call, args };
      }) };
      await session.completed(result);
      return toCompletion(result, request.model);
    },
    window: (model) => heldContextWindow(model, windows),
  };
}

/** The call metadata a run fixes — re-exported so an adapter names one type for it. */
export type { CompletionMetadata };
