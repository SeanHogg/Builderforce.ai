/**
 * `generate` — synthesise instruction-tuning rows from a capability prompt (moved from
 * `POST /api/ide/datasets/generate`). The source decides the count and the rows; the gateway
 * call itself is the {@link gatewayExampleGenerator} port, bound per request so the trace it
 * logs (surface `dataset-gen`) carries the caller's request context.
 */
import type { Env } from '../../../env';
import { completeJson } from '../../llm/completeJson';
import { newTraceId } from '../../llm/LlmProxyService';
import { logTrace } from '../../llm/traceLogger';
import { tenantProxyForPlan } from '../../llm/tenantProxy';
import { optionText, type DatasetSourceEntry, type ExampleGeneratorPort, type GeneratedExample } from './datasetSource';

/** A generated set caps itself here: one gateway call has to return it as one JSON array. */
export const MAX_GENERATED_EXAMPLES = 200;
const DEFAULT_GENERATED_EXAMPLES = 50;

function exampleCountOf(options: Record<string, unknown>): number {
  const raw = options.exampleCount;
  const n = typeof raw === 'number' && Number.isInteger(raw) && raw > 0 ? raw : DEFAULT_GENERATED_EXAMPLES;
  return Math.min(n, MAX_GENERATED_EXAMPLES);
}

/** The rows a generated dataset keeps: objects with a non-empty instruction and output. */
export function readDatasetExamples(value: unknown): GeneratedExample[] | null {
  if (!Array.isArray(value)) return null;
  return value
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => ({
      instruction: String(item['instruction'] ?? ''),
      input: String(item['input'] ?? ''),
      output: String(item['output'] ?? ''),
    }))
    .filter((ex) => ex.instruction.length > 0 && ex.output.length > 0);
}

export const generateSource: DatasetSourceEntry = {
  id: 'generate',
  // Generation takes a gateway round trip; the row exists first so the client can watch it.
  reservesRow: true,
  reserveMeta(input) {
    const capabilityPrompt = optionText(input.options, 'capabilityPrompt') ?? '';
    return { name: input.name?.trim() || 'Generated dataset', capabilityPrompt };
  },
  async collect(input, ports) {
    const capabilityPrompt = optionText(input.options, 'capabilityPrompt');
    if (!capabilityPrompt) return { ok: false, code: 'invalid_options', error: 'capabilityPrompt is required' };
    const count = exampleCountOf(input.options);
    input.onStatus?.(`Generating ${count} examples`);
    const generated = await ports.generator.generate(input.tenantId, capabilityPrompt, count);
    if (!generated.ok) return { ok: false, code: 'source_failed', error: generated.error };
    if (generated.examples.length === 0) return { ok: false, code: 'empty', error: 'AI response did not contain any usable examples' };
    return {
      ok: true,
      sourceItems: generated.examples.length,
      rows: generated.examples.map((ex) => ({ instruction: ex.instruction, input: ex.input, output: ex.output })),
      meta: { name: input.name?.trim() || 'Generated dataset', capabilityPrompt },
    };
  },
};

/** The request a generation is attributed to in the superadmin trace view. */
export interface GenerationRequestContext {
  /** The Worker's `waitUntil`, so the trace write outlives the response; absent in tests. */
  executionCtx: { waitUntil(promise: Promise<unknown>): void } | undefined;
  userId: string | null;
  requestIp: string | null;
  origin: string | null;
  userAgent: string | null;
}

/**
 * The gateway-backed generator. Dataset generation is the tenant's own training work, so it
 * prefers their connected BYO account (connected flagship leads), else the operator pool.
 */
export function gatewayExampleGenerator(env: Env, request: GenerationRequestContext): ExampleGeneratorPort {
  return {
    async generate(tenantId, capabilityPrompt, count) {
      if (!env.OPENROUTER_API_KEY) return { ok: false, error: 'OPENROUTER_API_KEY not configured' };
      const { proxy: service } = await tenantProxyForPlan(env, tenantId);
      const systemPrompt = `You are an expert AI trainer. Generate instruction-tuning examples. Return ONLY a valid JSON array of objects: {"instruction":"...","input":"...","output":"..."}. No other text.`;
      const userPrompt = `Generate ${count} diverse examples for: ${capabilityPrompt}. Return ONLY the JSON array.`;
      const datasetTraceId = newTraceId();
      const generated = await completeJson(
        { kind: 'proxy', proxy: service },
        { system: systemPrompt, user: userPrompt, maxTokens: 4096, useCase: 'dataset_generation', traceId: datasetTraceId },
        readDatasetExamples,
      );
      // Diagnostic trace for dataset generation (surface `dataset-gen`) so training-data
      // synthesis is attributable in the superadmin trace view alongside chat.
      const traced = generated.result ?? null;
      if (traced) {
        logTrace(env, request.executionCtx, {
          traceId: datasetTraceId, surface: 'dataset-gen',
          tenantId,
          userId: request.userId,
          result: traced, streamed: false,
          requestIp: request.requestIp,
          origin: request.origin,
          userAgent: request.userAgent,
          requestBody: { system: systemPrompt, user: userPrompt, max_tokens: 4096 },
          responseBody: null, errorMessage: null,
        });
      }
      if (!generated.ok) {
        return {
          ok: false,
          error: generated.reason === 'gateway' ? `Dataset generation failed: ${generated.detail}` : 'AI response did not contain a valid JSON array',
        };
      }
      return { ok: true, examples: generated.value };
    },
  };
}
