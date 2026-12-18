/**
 * transportProxy — the cloud run's ONE model seam (pipeline-bench §4): a `ModelTransport` spoken as the plan proxy's `complete`,
 * so a caller that supplies its own model (the bench's cassette, `CloudLoopOpts.modelTransport`) replaces ONLY the gateway call.
 * The cloud's model port still builds the request (`cloudAdapterModel.ts`), the turn recorder still parses the answer through the
 * proxy's one choice reader (`recordCloudLlmTurn` → `readProxyChoice`), and metering, the timeline, the trace and settle all run
 * as they do for a gateway turn. Production never sets the seam: {@link runProxyOf} then returns the plan proxy unchanged.
 */
import { samplingOfOpenAiFields, toRunRow, type ModelRequest, type ModelTransport } from '@builderforce/agent-run';
import type { ChatCompletionRequest, LlmProxyService, ProxyResult } from '../llm/LlmProxyService';

/**
 * The proxy request as the transport's request: the fields the model port routes by, nothing invented (each row read back by
 * the ONE `toRunRow`).
 *
 * The turn's sampling (`temperature`, `top_p`) is read back as `ModelRequest.sampling`, so the bench records what the model
 * policy decided and a change in it is request drift (D4).
 *
 * DROPPED, on purpose: `tool_choice`, `excludeModels` and `reasoning` have no place on a `ModelRequest`, so they never reach
 * the transport. The bench's cassette hashes the `ModelRequest` it is handed, so it cannot see them: a change in any of them is
 * never reported as request drift.
 */
function modelRequestOf(body: ChatCompletionRequest): ModelRequest {
  const b = body as unknown as Record<string, unknown>;
  const tools = Array.isArray(b.tools) && b.tools.length ? (b.tools as NonNullable<ModelRequest['tools']>) : undefined;
  return {
    messages: ((b.messages as Record<string, unknown>[] | undefined) ?? []).map((row) => toRunRow(row)),
    ...(typeof b.model === 'string' ? { model: b.model } : {}),
    ...(b.modelStrict === true ? { strict: true } : {}),
    ...(typeof b.role === 'string' ? { role: b.role } : {}),
    ...(tools ? { tools } : {}),
    ...(typeof b.max_tokens === 'number' ? { maxTokens: b.max_tokens } : {}),
    ...samplingOfOpenAiFields(b),
  };
}

/** A transport's completion as the proxy's result: an OpenAI-shaped JSON response the one choice reader parses. */
async function proxyResultOf(transport: ModelTransport, body: ChatCompletionRequest, signal?: AbortSignal): Promise<ProxyResult> {
  const completion = await transport.complete(modelRequestOf(body), signal);
  const message = {
    role: 'assistant',
    content: completion.content,
    ...(completion.toolCalls?.length ? { tool_calls: completion.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.arguments } })) } : {}),
  };
  const usage = completion.usage;
  const promptTokens = usage?.inputTokens ?? 0;
  const completionTokens = usage?.outputTokens ?? 0;
  const resolvedModel = completion.model ?? (typeof body.model === 'string' ? body.model : 'default');
  const response = new Response(JSON.stringify({
    model: resolvedModel,
    choices: [{ index: 0, message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }],
    usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens, total_tokens: promptTokens + completionTokens },
  }), { status: 200, headers: { 'content-type': 'application/json' } });
  return {
    response,
    resolvedModel,
    resolvedVendor: 'bench' as ProxyResult['resolvedVendor'],
    retries: 0,
    failovers: [],
    ...(usage ? {
      usage: {
        promptTokens, completionTokens, totalTokens: promptTokens + completionTokens,
        ...(usage.cacheReadTokens != null ? { cacheReadTokens: usage.cacheReadTokens } : {}),
      },
    } : {}),
  } as ProxyResult;
}

/** A transport as the proxy the cloud host hands its model port. Only `complete` is spoken: the model port calls nothing else. */
function transportProxy(transport: ModelTransport): LlmProxyService {
  return {
    complete: (body: ChatCompletionRequest, _headers?: Record<string, string>, _ctx?: unknown, signal?: AbortSignal) => proxyResultOf(transport, body, signal),
  } as unknown as LlmProxyService;
}

/** The run's proxy: the caller's transport when it supplies one (the bench), else the plan proxy, built as it always was. */
export function runProxyOf(modelTransport: ModelTransport | undefined, planProxy: () => LlmProxyService): LlmProxyService {
  return modelTransport ? transportProxy(modelTransport) : planProxy();
}
