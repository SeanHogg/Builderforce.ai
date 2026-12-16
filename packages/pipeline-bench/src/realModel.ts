/**
 * The real model a record/live run answers from when the driver hands the BenchModel no inner (spec §4 Modes). It is the ONE
 * gateway transport (`@builderforce/agent-run/gateway-transport`) over the shared wire client, configured from the environment:
 * `BF_EDITOR_KEY` (a gateway bearer: an editor key, or in CI the QA account's workspace token) and `BF_BASE_URL`, the gateway ROOT (defaulting to the platform's `EDITOR_GATEWAY_BASE`, the same meaning as the VSIX
 * `builderforce.baseUrl` setting). The transport base is that root's `/llm` route, so calls reach `<root>/llm/v1/chat/completions`.
 * Replay never builds it.
 * The key is never logged and never appears in an error message.
 */

import { gatewayModelTransport, type GatewayTransportOptions } from "@builderforce/agent-run/gateway-transport";
import type { ModelRequest, ModelTransport, RunMessage } from "@builderforce/agent-run";
import { readOpenAiToolCalls } from "@builderforce/agent-loop";
import { EDITOR_GATEWAY_BASE, resolvePlatformBaseUrl } from "@builderforce/device-auth";
import type { BrainStreamLike, BrainStreamOptions, BrainStreamResult } from "./contract.js";

/** The environment names the real model reads. */
const REAL_MODEL_ENV = { key: "BF_EDITOR_KEY", baseUrl: "BF_BASE_URL" } as const;

/** The surface the bench declares its gateway traffic as (attribution only; it is not the cloud runner's fail-closed value). */
export const BENCH_GATEWAY_SURFACE = "pipeline_bench";

export type RealModelEnv = Readonly<Record<string, string | undefined>>;

/** Build the gateway transport from the environment. Throws (naming the variable, never its value) when the key is absent. */
export function realModelTransport(
  env: RealModelEnv = process.env,
  make: (options: GatewayTransportOptions) => ModelTransport = gatewayModelTransport,
): ModelTransport {
  const apiKey = env[REAL_MODEL_ENV.key]?.trim();
  if (!apiKey) {
    throw new Error(
      `pipeline-bench: record/live needs ${REAL_MODEL_ENV.key} ` +
        "(a gateway bearer: an editor key, or in CI the QA account's workspace token) in the environment",
    );
  }
  const baseUrl = `${resolvePlatformBaseUrl(env[REAL_MODEL_ENV.baseUrl], EDITOR_GATEWAY_BASE)}/llm`;
  return make({ baseUrl, apiKey, surface: BENCH_GATEWAY_SURFACE });
}

/** An OpenAI chat row (the Brain's transcript shape) as the agent-run row the transport speaks. */
export function runMessageOf(row: Record<string, unknown>): RunMessage {
  const role = row.role as RunMessage["role"];
  const content = typeof row.content === "string"
    ? row.content
    : Array.isArray(row.content)
      ? row.content.map((part) => (typeof (part as { text?: unknown }).text === "string" ? (part as { text: string }).text : "")).join("")
      : "";
  const toolCalls = role === "assistant" ? readOpenAiToolCalls(row) : [];
  return {
    role,
    content,
    ...(toolCalls.length ? { toolCalls } : {}),
    ...(role === "tool" && typeof row.tool_call_id === "string" ? { toolCallId: row.tool_call_id } : {}),
  };
}

/**
 * The Brain stream request (`messages`, `tools`, `model`, `modelStrict`, `role`, `maxTokens`) as one transport request.
 *
 * Not carried, and why: image parts (`runMessageOf` keeps a row's text only; the suite attaches no picture), and the Brain's
 * `temperature`: `ModelRequest` has no sampling field and the gateway transport sends none, so a recording through this seam
 * runs at the gateway's default sampling until D4 adds `ModelRequest.sampling` (spec §6.1), which every transport then sends.
 * `modelStrict` becomes `ModelRequest.strict`, which the gateway transport does not put on the wire (Phase 0 leaves production's
 * body alone): the pin is held by record mode's exact-match check (`cassette.ts`), which fails on any other answering model.
 */
export function requestOfStream(opts: BrainStreamOptions): ModelRequest {
  const wire = opts as BrainStreamOptions & { messages?: Record<string, unknown>[]; tools?: ModelRequest["tools"]; role?: string; maxTokens?: number };
  return {
    messages: (wire.messages ?? []).map(runMessageOf),
    ...(wire.tools?.length ? { tools: wire.tools } : {}),
    ...(wire.model ? { model: wire.model } : {}),
    ...(wire.modelStrict ? { strict: true } : {}),
    ...(wire.role ? { role: wire.role } : {}),
    ...(typeof wire.maxTokens === "number" ? { maxTokens: wire.maxTokens } : {}),
  };
}

/** A Brain stream over the transport: one request, the answer delivered as one delta. */
export function streamOverTransport<O extends BrainStreamOptions>(transport: ModelTransport): BrainStreamLike<O> {
  return async (opts, handlers) => {
    const completion = await transport.complete(requestOfStream(opts), opts.signal);
    if (completion.model !== undefined) handlers?.onModel?.(completion.model, undefined);
    if (completion.content) handlers?.onTextDelta?.(completion.content);
    const toolCalls = (completion.toolCalls ?? []).map((c) => ({ id: c.id, name: c.name, args: c.arguments }));
    const finishReason = completion.finishReason ?? (toolCalls.length ? "tool_calls" : "stop");
    handlers?.onDone?.(finishReason);
    const usage = completion.usage;
    const result: BrainStreamResult = {
      text: completion.content,
      toolCalls,
      finishReason,
      ...(completion.model !== undefined ? { resolvedModel: completion.model } : {}),
      ...(usage ? { usage: { prompt: usage.inputTokens, completion: usage.outputTokens, cacheRead: usage.cacheReadTokens } } : {}),
    };
    return result;
  };
}
