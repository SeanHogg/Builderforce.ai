import { beforeEach, describe, expect, it, vi } from 'vitest';

const loadTrainingServiceArtifact = vi.hoisted(() => vi.fn());
const pkg = vi.hoisted(() => ({ loadTokenizer: vi.fn(), loadLM: vi.fn() }));
vi.mock('./trainingServiceAdapter', () => ({ loadTrainingServiceArtifact }));
vi.mock('@seanhogg/builderforce-memory-engine', () => ({ EvermindModelPackage: { fromBlob: () => pkg } }));

import { checkpointCompletion } from './checkpointCompletion';

const ref = { projectId: 'p', serviceId: 'train' };
const encoder = new TextEncoder();
const request = (body: unknown, stream = false) => ({ resourceId: 'chat', body: encoder.encode(JSON.stringify(body)), stream });
/** Characters are tokens; the model answers "hi!" one token per step. */
const tokenizer = {
  encode: (text: string) => [...text].map((c) => c.charCodeAt(0)),
  decode: (tokens: number[]) => String.fromCharCode(...tokens),
};
const answer = [...'hi!'].map((c) => c.charCodeAt(0));

async function collect(gen: AsyncGenerator<Uint8Array>): Promise<string> {
  let text = '';
  for await (const chunk of gen) text += new TextDecoder().decode(chunk);
  return text;
}

describe('checkpointCompletion', () => {
  beforeEach(() => {
    loadTrainingServiceArtifact.mockReset().mockResolvedValue({ evermindPackage: new Blob() });
    pkg.loadTokenizer.mockReset().mockReturnValue(tokenizer);
    let step = 0;
    pkg.loadLM.mockReset().mockReturnValue({
      generate: (_tokens: number[], { maxNewTokens }: { maxNewTokens: number }) =>
        maxNewTokens === 1 ? [answer[step++ % answer.length]!] : answer.slice(0, maxNewTokens),
    });
  });

  it.each([
    ['no messages', { messages: [] }, 'text messages'],
    ['a non-text message', { messages: [{ content: [{ type: 'image' }] }] }, 'text messages'],
    ['a temperature out of range', { messages: [{ content: 'q' }], temperature: 3 }, 'between 0 and 2'],
    ['too many completion tokens', { messages: [{ content: 'q' }], max_tokens: 65 }, '1 to 64'],
    ['a fractional token count', { messages: [{ content: 'q' }], max_tokens: 1.5 }, '1 to 64'],
    ['an over-long prompt', { messages: [{ content: 'x'.repeat(2049) }] }, '2048'],
  ])('refuses %s before reading the checkpoint', async (_name, body, message) => {
    await expect(collect(checkpointCompletion(ref, 'local:training/train', request(body)))).rejects.toThrow(message);
    expect(loadTrainingServiceArtifact).not.toHaveBeenCalled();
  });

  it('refuses a checkpoint packaged without a tokenizer', async () => {
    pkg.loadTokenizer.mockReturnValue(null);
    await expect(collect(checkpointCompletion(ref, 'm', request({ messages: [{ content: 'q' }] })))).rejects.toThrow('no tokenizer');
  });

  it('answers a non-streaming request as one chat completion with usage', async () => {
    const text = await collect(checkpointCompletion(ref, 'local:training/train', request({ messages: [{ content: 'ab' }], max_tokens: 2 })));
    const body = JSON.parse(text);
    expect(loadTrainingServiceArtifact).toHaveBeenCalledWith(ref);
    expect(body).toMatchObject({
      object: 'chat.completion', model: 'local:training/train',
      choices: [{ message: { role: 'assistant', content: 'hi' }, finish_reason: 'length' }],
      usage: { prompt_tokens: 2, completion_tokens: 2, total_tokens: 4 },
    });
  });

  it('streams server-sent chunks ending in [DONE]', async () => {
    const text = await collect(checkpointCompletion(ref, 'm', request({ messages: [{ content: 'ab' }], max_tokens: 3 }, true)));
    const events = text.trim().split('\n\n').map((line) => line.replace(/^data: /, ''));
    expect(events.at(-1)).toBe('[DONE]');
    const chunks = events.slice(0, -1).map((event) => JSON.parse(event));
    expect(chunks[0].choices[0].delta).toEqual({ role: 'assistant' });
    expect(chunks.map((chunk) => chunk.choices[0].delta.content ?? '').join('')).toBe('hi!');
    expect(chunks.at(-1).choices[0].finish_reason).toBe('length');
  });
});
