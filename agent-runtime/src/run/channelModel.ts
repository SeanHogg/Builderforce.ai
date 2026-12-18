/**
 * The channel path's MODEL port: where an embedded-runner model turn runs.
 *
 * The runner hands the loop a {@link StreamFn} (the provider's stream, bound by the runner to its route and auth) and a `Model`.
 * This port is that stream behind the agent's `ModelTransport`: the agent asks for a model by NAME, the port resolves the name to
 * the `Model` the runner resolved, turns the transcript into the provider's messages (through the runner's own `transformContext`
 * and `convertToLlm`), streams the answer, forwards the provider's events to the surface as they arrive, and hands the agent
 * the finished answer with its native blocks. It decides nothing: which model, when to swap, and what a stalled turn earns are
 * the agent's.
 *
 * A model is named by its REF (`provider/id`): on-prem the same id is served by several providers, so the id alone cannot say
 * what has been tried. The ref is what the agent's model policy tracks and what the host's fallback picker compares against.
 */

import { ModelTransportError, samplingFields } from "@builderforce/agent-run";
import type { ModelCompletion, ModelRequest, ModelTransport, RunMessage } from "@builderforce/agent-run";
import { isVolatileTail } from "@seanhogg/builderforce-memory/handoff";
import { toolWireNameCodec } from "@seanhogg/builderforce-mcp";
import { resolveContextWindowTokens } from "../agents/context-window.js";
import type { AgentLoopConfig } from "../builderforce/agent-loop/agent-loop-config.js";
import { modelRef } from "../builderforce/agent-loop/stall-recovery.js";
import type { StreamFn } from "../builderforce/agent-loop/stream.js";
import type { AgentMessage, AgentTool } from "../builderforce/model/agent-types.js";
import type { AssistantMessage, Context, Message, Model, Tool, ToolCall } from "../builderforce/model/types.js";
import type { AgentEventBridge } from "./agentEventBridge.js";
import { modelUsageOf, toAgentMessage, toRunRow } from "./channelMessages.js";

/** The models of one run by ref: the one it started on, and every successor the host's picker has offered. */
export class ChannelModels {
  private readonly byRef = new Map<string, Model>();
  active: Model;

  constructor(start: Model) {
    this.active = start;
    this.byRef.set(modelRef(start), start);
  }

  add(model: Model): string {
    const ref = modelRef(model);
    this.byRef.set(ref, model);
    return ref;
  }

  /** The model a name asks for; the run's active one when it names none (or one this run never met). */
  resolve(ref: string | undefined): Model {
    return (ref ? this.byRef.get(ref) : undefined) ?? this.active;
  }
}

// biome-ignore lint/suspicious/noExplicitAny: the runner's tools carry their own parameter schemas
type AnyTool = AgentTool<any>;

export interface ChannelModelOptions {
  models: ChannelModels;
  streamFn: StreamFn;
  config: AgentLoopConfig;
  tools: readonly AnyTool[];
  bridge: AgentEventBridge;
}

/** The provider's view of the tools the agent advertised this turn: the runner's own tool objects, by name, in the agent's order. */
function advertised(request: ModelRequest, tools: readonly AnyTool[]): Tool[] | undefined {
  if (!request.tools) return undefined;
  const byName = new Map(tools.map((t) => [t.name, t]));
  const out = request.tools.map((s) => byName.get(s.function.name)).filter((t): t is AnyTool => t !== undefined);
  return out.length > 0 ? out : undefined;
}

/** The transcript as the runner's messages: the leading system rows are the system prompt, a later system row is a note the model reads as the user's. */
function transcriptOf(
  rows: readonly RunMessage[],
  model: Model,
  mapPrompt: (text: string) => string,
): { systemPrompt: string; messages: AgentMessage[] } {
  const toolNames = new Map<string, string>();
  const system: string[] = [];
  const messages: AgentMessage[] = [];
  let lead = true;
  for (const row of rows) {
    if (row.role === "system" && lead) {
      system.push(mapPrompt(row.content));
      continue;
    }
    lead = false;
    const message = row.role === "system" ? toRunRow({ role: "user", content: mapPrompt(row.content), timestamp: Date.now() }) : row;
    const converted = toAgentMessage(message, { model, toolNames, forModel: true });
    if (converted) messages.push(converted);
  }
  return { systemPrompt: system.join("\n\n"), messages };
}

function mapToolCall(call: ToolCall, mapName: (name: string) => string): ToolCall {
  const name = mapName(call.name);
  return name === call.name ? call : { ...call, name };
}

function mapAssistant(message: AssistantMessage, mapName: (name: string) => string): AssistantMessage {
  const content = message.content.map((block) => block.type === "toolCall" ? mapToolCall(block, mapName) : block);
  return content.some((block, index) => block !== message.content[index]) ? { ...message, content } : message;
}

/**
 * The reply bound the provider is sent for the run's ask: never more than the model itself can write. The run sizes its ask from the window
 * it holds back (a 64K window asks 16,000); a vendor whose output cap is lower (8K) refuses the larger number outright. A model that
 * declares no cap leaves the ask as it is.
 */
export function replyBound(asked: number, model: Model): number {
  return model.maxTokens > 0 ? Math.min(asked, model.maxTokens) : asked;
}

/**
 * The stream options' sampling for a turn: the temperature the model policy decided (the ONE role table, the runner's configured
 * temperature outranking it through `RunPolicy.sampling`), never the runner's config read here. The channel stream takes no topP.
 */
export function channelSampling(request: Pick<ModelRequest, "sampling">): { temperature?: number } {
  const { temperature } = samplingFields(request.sampling);
  return temperature !== undefined ? { temperature } : {};
}

export function channelModelTransport(options: ChannelModelOptions): ModelTransport {
  const { models, streamFn, config, bridge } = options;
  const codec = toolWireNameCodec(options.tools.map(({ name }) => name), options.tools.flatMap(({ name, wireName }) =>
    wireName ? [{ name, wireName }] : []));
  const mapPrompt = codec?.mapPrompt ?? ((text: string) => text);

  /** One provider turn; the surface hears the answer as it is written. */
  async function ask(request: ModelRequest, signal: AbortSignal | undefined): Promise<ModelCompletion> {
    const model = models.resolve(request.model);
    const tailRow = request.messages.at(-1);
    const hasTail = tailRow !== undefined && tailRow.role === "user" && isVolatileTail(tailRow);
    const { systemPrompt, messages: history } = transcriptOf(hasTail ? request.messages.slice(0, -1) : request.messages, model, mapPrompt);
    const prepared = config.transformContext ? await config.transformContext(history, signal) : history;
    const converted: Message[] = await config.convertToLlm(prepared);
    const advertisedTools = advertised(request, options.tools);
    const messages = codec ? converted.map((message) => {
      if (message.role === "assistant") return mapAssistant(message, codec.toWire);
      if (message.role !== "toolResult") return message;
      const toolName = codec.toWire(message.toolName);
      return toolName === message.toolName ? message : { ...message, toolName };
    }) : converted;
    const context: Context = {
      systemPrompt,
      // The run's volatile tail rides LAST, built per request and never part of the conversation.
      messages: hasTail ? [...messages, { role: "user", content: mapPrompt(tailRow.content), timestamp: Date.now() }] : messages,
      tools: codec ? advertisedTools?.map((tool) => {
        const name = codec.toWire(tool.name);
        return name === tool.name ? tool : { ...tool, name, parameters: tool.wireParameters ?? tool.parameters };
      }) : advertisedTools,
    };
    const apiKey = (config.getApiKey ? await config.getApiKey(model.provider) : undefined) || config.apiKey;
    const response = await streamFn(model, context, { apiKey, ...channelSampling(request), maxTokens: request.maxTokens !== undefined ? replyBound(request.maxTokens, model) : config.maxTokens, signal });
    let final: AssistantMessage | undefined;
    for await (const event of response) {
      if (event.type === "done" || event.type === "error") {
        final = await response.result();
        break;
      }
      if (!codec) {
        bridge.modelEvent(event);
      } else {
        const partial = mapAssistant(event.partial, codec.fromWire);
        bridge.modelEvent(event.type === "toolcall_end"
          ? { ...event, partial, toolCall: mapToolCall(event.toolCall, codec.fromWire) }
          : { ...event, partial });
      }
    }
    final ??= await response.result();
    if (codec) final = mapAssistant(final, codec.fromWire);
    bridge.modelEnd(final);
    // An errored or aborted turn is the run's end, never a turn that acted: the agent is told it failed, and the message stays
    // in the run's record (`AgentEventBridge.modelEnd`).
    if (final.stopReason === "error" || final.stopReason === "aborted") {
      throw new ModelTransportError(final.errorMessage ?? `the model turn ${final.stopReason}`, undefined, { routable: false });
    }
    const row = toRunRow(final);
    return {
      content: row.content,
      toolCalls: row.toolCalls ?? [],
      usage: modelUsageOf(final.usage),
      model: modelRef(model),
      ...(final.stopReason === "length" ? { interrupted: "truncated" as const } : {}),
      ...(row.parts ? { parts: row.parts } : {}),
      ...(row.meta ? { meta: row.meta } : {}),
    };
  }

  return {
    complete: (request, signal) => ask(request, signal),
    window: (ref) => resolveContextWindowTokens(models.resolve(ref)),
    ...(config.pickFallbackModel
      ? {
          pickFallback: (tried: readonly string[]) => {
            const next = config.pickFallbackModel!(tried);
            return next ? models.add(next) : undefined;
          },
        }
      : {}),
  };
}
