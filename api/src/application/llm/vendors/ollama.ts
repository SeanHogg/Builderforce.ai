/**
 * Ollama Cloud vendor module — managed open-weight models behind a paid Ollama API key.
 *
 * Note: Ollama uses a non-OpenAI response shape (`raw.message.content`,
 * `raw.eval_count`, `raw.prompt_eval_count`) so it ships its own parser.
 *
 * Streaming is intentionally omitted: Ollama emits NDJSON, not SSE, and
 * adapting that to OpenAI SSE for downstream consumers is non-trivial. The
 * orchestrator will skip this vendor when a streaming request is dispatched.
 */

import { finiteNumber } from '@seanhogg/builderforce-memory/wire';
import { catalogById } from '../catalogIndex';
import {
  executeChatCompletion,
  forwardCallOpts,
  type AiModelTier,
  type ResponseParser,
  type VendorCallParams,
  type VendorCallResult,
  type VendorModelEntry,
  type VendorModule,
  type VendorUsage,
  withoutPromptCacheKey,
} from './types';
import { withObjectToolCallArguments } from '../toolCallArguments';
import type { ChatMessageLike } from '../messageShapeSanitizer';

const ENDPOINT = 'https://ollama.com/api/chat';

const CATALOG: ReadonlyArray<VendorModelEntry> = [
  { id: 'gpt-oss:120b',            tier: 'FREE', weights: 'gpt-oss-120b', label: 'GPT-OSS 120B (Ollama Cloud)',         brand: 'Ollama' },
  { id: 'kimi-k2.6:cloud',         tier: 'FREE', label: 'Kimi K2.6 (Ollama Cloud)',            brand: 'Ollama' },
  { id: 'glm-5.1:cloud',           tier: 'FREE', label: 'GLM 5.1 (Ollama Cloud)',              brand: 'Ollama' },
  { id: 'deepseek-v4-flash:cloud', tier: 'FREE', weights: 'deepseek-v4-flash', label: 'DeepSeek V4 Flash (Ollama Cloud)',    brand: 'Ollama' },
  { id: 'gemma4',                  tier: 'FREE', label: 'Gemma 4 (Ollama)',                    brand: 'Ollama' },
  { id: 'qwen3.5',                 tier: 'FREE', label: 'Qwen 3.5 (Ollama)',                   brand: 'Ollama' },
  { id: 'qwen3-coder-next',        tier: 'FREE', label: 'Qwen 3 Coder (Ollama · code)',        brand: 'Ollama' },
  { id: 'ministral-3',             tier: 'FREE', label: 'Ministral 3 (Ollama · small/fast)',   brand: 'Ollama' },
];

const CATALOG_BY_ID = catalogById(CATALOG);

function tierForOllamaModel(modelId: string): AiModelTier {
  return CATALOG_BY_ID.get(modelId)?.tier ?? 'FREE';
}

export const parseOllamaResponse: ResponseParser = (raw) => {
  const r = raw as { message?: { content?: unknown }; prompt_eval_count?: unknown; eval_count?: unknown };
  const content = String(r?.message?.content ?? '');
  // Ollama's native token fields (`prompt_eval_count` / `eval_count`) don't match
  // the OpenAI/Anthropic aliases `pickUsage` reads, and it derives `total_tokens`
  // by summing the two — so this stays a bespoke assembly. Only the numeric
  // coercion is shared (`finiteNumber`), keeping the "absent vs zero" boundary
  // identical to the OpenAI-shape parser.
  const promptTokens     = finiteNumber(r?.prompt_eval_count);
  const completionTokens = finiteNumber(r?.eval_count);
  const usage: VendorUsage = {};
  if (promptTokens     !== undefined) usage.prompt_tokens     = promptTokens;
  if (completionTokens !== undefined) usage.completion_tokens = completionTokens;
  if (promptTokens !== undefined && completionTokens !== undefined) {
    usage.total_tokens = promptTokens + completionTokens;
  }
  return { content, ...(Object.keys(usage).length > 0 ? { usage } : {}) };
};

/**
 * Ollama's native `/api/chat` request body — `options.num_predict`/`temperature`/
 * `top_p` instead of OpenAI's top-level fields, no `tool_choice`. Shared by the Cloud
 * module (below) and the self-hosted `ollama-local` module (`ollamaLocal.ts`) so the
 * two never drift on wire format.
 */
export function buildOllamaChatBody(params: VendorCallParams): Record<string, unknown> {
  const { model, messages, tools, maxTokens, temperature, topP, extraBody } = params;
  const options: Record<string, unknown> = {};
  if (maxTokens   != null) options['num_predict'] = maxTokens;
  if (temperature != null) options['temperature'] = temperature;
  if (topP        != null) options['top_p']       = topP;

  return {
    model,
    // Native `/api/chat` takes tool-call arguments as an OBJECT; a replayed call whose
    // arguments never parsed goes out as `{}` (toolCallArguments.ts).
    messages: withObjectToolCallArguments(messages as unknown as ChatMessageLike[]),
    stream: false,
    ...(tools ? { tools } : {}),
    ...(Object.keys(options).length > 0 ? { options } : {}),
    // Ollama does not declare `acceptsPromptCacheKey`, so the default drop applies.
    ...(withoutPromptCacheKey(extraBody) ?? {}),
  };
}

export const ollamaModule: VendorModule = {
  id: 'ollama',
  catalog: CATALOG,
  tierFor: tierForOllamaModel,
  // Local/self-hosted-style runtime: never auto-cascade a (cloud) run onto it.
  // Ollama emits a non-OpenAI shape, ships no streaming, and rejects some tool
  // payloads with a vendor-specific 400 ("Value looks like object…") — so a cloud
  // coding agent that silently failed over onto `ollama/gpt-oss:120b` just dies.
  // Stays reachable ONLY via an explicit `ollama/<id>` pin (genuine on-prem use);
  // excluded from the FREE/PRO failover pools by `autoRoutableModelsByTier`.
  autoRoute: false,
  apiKeyFrom(env) { return env.OLLAMA_API_KEY ?? null; },
  async call(params: VendorCallParams): Promise<VendorCallResult> {
    return executeChatCompletion({
      vendorId: 'ollama',
      endpoint: ENDPOINT,
      apiKey: params.apiKey,
      model: params.model,
      body: buildOllamaChatBody(params),
      parseResponse: parseOllamaResponse,
      ...forwardCallOpts(params),
    });
  },
  // No callStream — Ollama emits NDJSON not SSE; orchestrator will skip during streaming dispatch.
};
