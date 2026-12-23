/**
 * A `ModelTransport` over an OpenAI-compatible chat-completions relay: the launcher page's AI relay (`/__bf/ai`, the
 * host attaching the signed-in session), or any host function that posts a body and returns the JSON answer. The
 * environment's agents reach a model only through it, so no credential is ever in the page.
 *
 * It translates and nothing else: the row shapes are agent-loop's (`toOpenAiToolCall`, `readOpenAiToolCalls`), the
 * agent's role rides the body as `role` (the gateway routes by it; no model id is named unless the policy pinned one),
 * and a turn is priced by the ONE call-cost arithmetic (`@builderforce/spend-contract` over the release's price book,
 * as the Brain prices its gateway calls) into `ModelUsage.pricedMc`. A turn whose model or usage is unknown is UNPRICED,
 * never free.
 */
import { completionInterruption, readOpenAiToolCalls, toOpenAiToolCall, type TurnInterruption } from "@builderforce/agent-loop";
import { maxOutputTokensOf, priceForUsage, snapshotPriceBook, tieredPriceOf, type ModelPrice, type PriceBook } from "@builderforce/model-catalog";
import { computeCostMillicents, usdToMillicents } from "@builderforce/spend-contract";
import { openAiSamplingFields, type ModelCompletion, type ModelRequest, type ModelTransport, type ModelUsage, type RunMessage } from "@builderforce/agent-run";

export interface RelayModelTransportDeps {
  /** Send one chat-completions body (not streamed) and return the parsed JSON answer. A transport failure throws. */
  complete(body: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>;
  /** Prices for `pricedMc`. Default: the release's bundled snapshot. */
  book?: PriceBook;
}

/** One transcript row on the wire. */
export function toWireMessage(message: RunMessage): Record<string, unknown> {
  if (message.role === "tool") return { role: "tool", tool_call_id: message.toolCallId ?? "", content: message.content };
  if (message.role === "assistant" && message.toolCalls && message.toolCalls.length > 0) {
    return { role: "assistant", content: message.content, tool_calls: message.toolCalls.map(toOpenAiToolCall) };
  }
  return { role: message.role, content: message.content };
}

/** The request as a chat-completions body. */
export function toWireBody(request: ModelRequest): Record<string, unknown> {
  return {
    messages: request.messages.map(toWireMessage),
    // A hard pin is sent as one, so the gateway serves that model or fails the turn (D4).
    ...(request.model ? { model: request.model, ...(request.strict ? { strict: true } : {}) } : {}),
    ...(request.role ? { role: request.role } : {}),
    // The model policy's sampling for the turn's role (the ONE table): sent, never decided here (D4).
    ...openAiSamplingFields(request.sampling),
    ...(request.tools && request.tools.length > 0 ? { tools: request.tools, ...(request.toolChoice ? { tool_choice: request.toolChoice } : {}) } : {}),
    ...(request.maxTokens ? { max_tokens: request.maxTokens } : {}),
    stream: false,
  };
}

const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);

/**
 * The cost the gateway itself reports for the call, in millicents: the OpenRouter-style `usage.cost` (USD) the /llm/v1 proxy
 * passes through from a vendor that bills per call. Absent when the answer carries none. (The proxy's `x-builderforce-charged`
 * header is a wallet figure on API-key calls only, and `complete` hands this transport the JSON body, never the headers.)
 */
export function gatewayCostMc(usage: Record<string, unknown>): number | undefined {
  const cost = usage.cost;
  return typeof cost === "number" && Number.isFinite(cost) && cost >= 0 ? usdToMillicents(cost) : undefined;
}

/**
 * The answer's usage. A cost the gateway reports is the turn's measured price; when the book also prices the model, the dearer of
 * the two counts (see below); with neither it carries no `pricedMc` (the workforce counts it at a ceiling and flags it estimated).
 */
export function usageOf(answer: Record<string, unknown>, book: PriceBook): ModelUsage | undefined {
  const usage = answer.usage as Record<string, unknown> | undefined;
  if (!usage || typeof usage !== "object") return undefined;
  const inputTokens = count(usage.prompt_tokens);
  const outputTokens = count(usage.completion_tokens);
  const cacheReadTokens = count((usage.prompt_tokens_details as Record<string, unknown> | undefined)?.cached_tokens);
  const model = typeof answer.model === "string" ? answer.model : undefined;
  const price = model ? priceForUsage(book, model, { promptTokens: inputTokens }) : undefined;
  const billedMc = gatewayCostMc(usage);
  const bookMc = price
    ? computeCostMillicents({ prompt: price.input, completion: price.output }, { promptTokens: inputTokens, completionTokens: outputTokens, totalTokens: inputTokens + outputTokens, cacheReadTokens: Math.min(cacheReadTokens, inputTokens) })
    : undefined;
  // Both known: the dearer. A BYOK call's `cost` can be only the router's own fee, so the gateway figure alone could undercount a turn the book prices fully.
  const pricedMc = billedMc !== undefined && bookMc !== undefined ? Math.max(billedMc, bookMc) : billedMc ?? bookMc;
  return { inputTokens, outputTokens, ...(cacheReadTokens > 0 ? { cacheReadTokens } : {}), ...(pricedMc !== undefined ? { pricedMc } : {}) };
}

/**
 * The release's bundled price book (what `createRelayModelTransport` prices a turn with) as THE tiered lookup, for a caller
 * that prices a ceiling from the same book: direct-vendor ids and long-context tiers included, as `priceForUsage` reads them.
 */
export function bundledTieredPrices(): { tieredPriceOf(model: string): ModelPrice | undefined } {
  const book = snapshotPriceBook();
  return { tieredPriceOf: (model) => tieredPriceOf(book, model) };
}

/**
 * Was this JSON answer cut short? Its `finish_reason`, else its `usage.completion_tokens` against the output ceiling the
 * gateway's `_builderforce.maxTokens` names (the plan / guest clamp this transport cannot see from its own `max_tokens`).
 */
export function answerInterruption(answer: Record<string, unknown>, choice: Record<string, unknown>): TurnInterruption | undefined {
  const usage = answer.usage as Record<string, unknown> | undefined;
  const gateway = answer._builderforce as Record<string, unknown> | undefined;
  const completionTokens = typeof usage?.completion_tokens === "number" ? usage.completion_tokens : undefined;
  const maxTokens = typeof gateway?.maxTokens === "number" ? gateway.maxTokens : undefined;
  const finishReason = typeof choice.finish_reason === "string" ? choice.finish_reason : null;
  return completionInterruption({ finishReason, completionTokens, maxTokens }) ?? undefined;
}

export function createRelayModelTransport(deps: RelayModelTransportDeps): ModelTransport {
  const book = deps.book ?? snapshotPriceBook();
  return {
    // The model's own per-response ceiling (the catalog's), for the kernel's per-turn hold; never sent as `max_tokens`.
    maxOutput: (model) => maxOutputTokensOf(model),
    async complete(request, signal): Promise<ModelCompletion> {
      const answer = (await deps.complete(toWireBody(request), signal)) as Record<string, unknown> | undefined;
      const choice = (Array.isArray(answer?.choices) ? answer.choices[0] : undefined) as Record<string, unknown> | undefined;
      const message = (choice?.message ?? {}) as Record<string, unknown>;
      if (!answer || !choice) throw new Error("The model relay answered without a choice.");
      const toolCalls = readOpenAiToolCalls(message);
      const usage = usageOf(answer, book);
      // The ONE reading of a cut-off (agent-loop `completionInterruption`): every vendor spelling of the ceiling, a call the
      // provider could not parse, and completion tokens reaching the ceiling the gateway's `_builderforce` envelope names.
      const interrupted = answerInterruption(answer, choice);
      return {
        content: typeof message.content === "string" ? message.content : "",
        ...(toolCalls.length > 0 ? { toolCalls } : {}),
        ...(usage ? { usage } : {}),
        ...(typeof answer.model === "string" ? { model: answer.model } : {}),
        // An answer cut off at its token ceiling, or a call the provider could not parse, is the kernel's to recover (`TurnInterruption`).
        ...(interrupted ? { interrupted } : {}),
      };
    },
  };
}
