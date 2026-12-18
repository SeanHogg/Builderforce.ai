/** The Brain completion's request body (`streamChatRequestBody`): sampling from the ONE role table, gateway-only routing fields. */
import { describe, expect, it } from 'vitest';
import { streamChatRequestBody } from './streamChatRequestBody';
import type { BrainTransport, StreamChatOptions } from './streamChatCompletion';

const transport = (over: Partial<BrainTransport> = {}): BrainTransport => ({ baseUrl: 'https://gw.test', getToken: () => null, ...over });
const messages = [{ role: 'user' as const, content: 'hi' }];
const bodyOf = (opts: Partial<StreamChatOptions>) =>
  streamChatRequestBody({ transport: transport(), messages, ...opts } as StreamChatOptions).body;

describe('streamChatRequestBody', () => {
  it('regression: a call that states no sampling sends the role table row for its role (chat when it names none)', () => {
    expect(bodyOf({})).toMatchObject({ temperature: 0.3 });
    expect(bodyOf({ role: 'plan' })).toMatchObject({ temperature: 0 });
  });

  it('regression: a stated topP alone is sent alone, with no temperature', () => {
    const body = bodyOf({ topP: 0.8 });
    expect(body).toMatchObject({ top_p: 0.8 });
    expect(body).not.toHaveProperty('temperature');
  });

  it('sends no sampling when the provider chooses it', () => {
    const { body } = streamChatRequestBody({ transport: transport({ providerSampling: true }), messages } as StreamChatOptions);
    expect(body).not.toHaveProperty('temperature');
    expect(body).not.toHaveProperty('top_p');
  });

  it('names the model (or the transport default) and sends strict only on the gateway', () => {
    expect(streamChatRequestBody({ transport: transport({ defaultModel: 'd' }), messages } as StreamChatOptions).model).toBe('d');
    expect(bodyOf({ model: 'm', modelStrict: true })).toMatchObject({ model: 'm', strict: true });
    const openai = streamChatRequestBody({ transport: transport({ wire: 'openai' }), messages, model: 'm', modelStrict: true, role: 'code' } as StreamChatOptions).body;
    expect(openai).not.toHaveProperty('strict');
    expect(openai).not.toHaveProperty('role');
  });
});
