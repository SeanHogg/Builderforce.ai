import { describe, expect, it } from 'vitest';
import { stripStandardFields } from './poolRouting';
import { STANDARD_IMAGE_BODY_FIELDS } from './ImageProxyService';

// The image surface now calls the chat surface's `stripStandardFields` with its own field set
// (it kept a private copy before). Both lists must keep stripping exactly what they did.

describe('stripStandardFields', () => {
  it('regression: the default (chat) list strips the chat + gateway-only fields and passes the rest through', () => {
    const body = {
      model: 'm', messages: [], temperature: 0.2, max_tokens: 10, top_p: 1, stream: false,
      useCase: 'u', metadata: { a: 1 }, modelStrict: true, strict: true, baseline: 'b', routingMode: 'auto',
      excludeModels: ['x'], role: 'plan', arcStage: 's', _builderforce: { vendorTimeoutMs: 1 }, reasoning: { level: 'high' },
      tools: [{ type: 'function' }], tool_choice: 'auto', response_format: { type: 'json_object' }, reasoning_effort: 'high',
      prompt: 'p', size: '1024x1024',
    };
    expect(stripStandardFields(body)).toEqual({
      tools: [{ type: 'function' }], tool_choice: 'auto', response_format: { type: 'json_object' }, reasoning_effort: 'high',
      prompt: 'p', size: '1024x1024',
    });
  });

  it('regression: STANDARD_IMAGE_BODY_FIELDS strips the image fields and passes chat-only fields through', () => {
    const body = {
      model: 'm', prompt: 'p', size: '1024x1024', n: 2, response_format: 'b64_json', useCase: 'u', metadata: { a: 1 },
      quality: 'hd', style: 'vivid', messages: [], temperature: 0.5,
    };
    expect(stripStandardFields(body, STANDARD_IMAGE_BODY_FIELDS)).toEqual({ quality: 'hd', style: 'vivid', messages: [], temperature: 0.5 });
  });

  it('regression: the image list is exactly model/prompt/size/n/response_format/useCase/metadata', () => {
    expect([...STANDARD_IMAGE_BODY_FIELDS].sort()).toEqual(['metadata', 'model', 'n', 'prompt', 'response_format', 'size', 'useCase']);
  });

  it('regression: the result is a new object and the body is not mutated', () => {
    const body = { model: 'm', extra: 1 };
    const out = stripStandardFields(body);
    expect(out).toEqual({ extra: 1 });
    expect(body).toEqual({ model: 'm', extra: 1 });
    expect(stripStandardFields({ model: 'm' }, STANDARD_IMAGE_BODY_FIELDS)).toEqual({});
  });
});
