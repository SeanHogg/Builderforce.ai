import { describe, expect, it } from 'vitest';
import { vendorOutputCeiling } from './vendors';
import { codexRequestBody } from './vendors/openaiCodex';
import { instrumentStream } from './streamDiagnostics';

describe('vendorOutputCeiling', () => {
  it('regression: names the max_tokens a ceiling-honouring vendor was sent (the guest clamp is otherwise invisible)', () => {
    expect(vendorOutputCeiling('openrouter', 3_200)).toBe(3_200);
  });

  it('regression: names NO ceiling for a vendor that omits it upstream, so a long BYO turn is never read as cut off', () => {
    expect(vendorOutputCeiling('openai-codex', 3_200)).toBeUndefined();
    expect(vendorOutputCeiling('xai-oauth', 3_200)).toBeUndefined();
  });

  it('names none when the request set none', () => {
    expect(vendorOutputCeiling('openrouter', undefined)).toBeUndefined();
    expect(vendorOutputCeiling('openrouter', 0)).toBeUndefined();
  });

  it('the omitting vendor\'s body builder reads the same declaration (no max_output_tokens sent)', () => {
    const body = codexRequestBody({ model: 'gpt-5.6-sol', messages: [{ role: 'user', content: 'hi' }], maxTokens: 3_200 } as never);
    expect(body).not.toHaveProperty('max_output_tokens');
  });
});

describe('the stream terminal frame', () => {
  it('regression: carries maxTokens beside the routing fields', async () => {
    const source = new Response('data: [DONE]\n\n').body!;
    const text = await new Response(instrumentStream(source, { payload: { failovers: [], resolvedModel: 'm', resolvedVendor: 'openrouter', maxTokens: 3_200 } })).text();
    const line = text.split('\n').find((l) => l.includes('_builderforce'))!;
    expect((JSON.parse(line.slice('data: '.length)) as { _builderforce: { maxTokens?: number } })._builderforce.maxTokens).toBe(3_200);
  });

  it('omits maxTokens when no ceiling was named', async () => {
    const source = new Response('data: [DONE]\n\n').body!;
    const text = await new Response(instrumentStream(source, { payload: { failovers: [], resolvedModel: 'm', resolvedVendor: 'openrouter' } })).text();
    expect(text).not.toContain('maxTokens');
  });
});
