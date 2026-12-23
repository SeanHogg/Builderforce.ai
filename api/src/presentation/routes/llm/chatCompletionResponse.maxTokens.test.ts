import { describe, expect, it } from 'vitest';
import { buildCompletionEnvelope } from './chatCompletionResponse';

type EnvelopeInput = Parameters<typeof buildCompletionEnvelope>[1];
const ctx = { req: { header: () => undefined } } as unknown as Parameters<typeof buildCompletionEnvelope>[0];

const input = (maxTokens?: number): EnvelopeInput => ({
  upstream: { choices: [{ finish_reason: 'tool_calls' }], usage: { completion_tokens: 3_200 } },
  access: { effectivePlan: 'free' },
  poolAccess: { effectivePlan: 'free', premiumOverride: false },
  result: { resolvedModel: 'm', resolvedVendor: 'openrouter', retries: 0, failovers: [], ...(maxTokens ? { maxTokens } : {}) },
  traceId: 'llm-1',
  llmProduct: 'builderforce',
  callerUseCase: null,
  callerMetadata: null,
  caps: { usageToday: 0, planDailyLimit: 0 },
  creditsCharged: 0,
} as unknown as EnvelopeInput);

describe('buildCompletionEnvelope — the output ceiling', () => {
  it('regression: the non-streaming envelope names the ceiling the request went upstream with, as the stream frame does', () => {
    expect(buildCompletionEnvelope(ctx, input(3_200))._builderforce).toMatchObject({ maxTokens: 3_200 });
  });

  it('omits it when the request set none', () => {
    expect(buildCompletionEnvelope(ctx, input())._builderforce).not.toHaveProperty('maxTokens');
  });
});
