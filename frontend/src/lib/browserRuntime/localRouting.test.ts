import { expect, it, vi } from 'vitest';
import { dispatchModel, runOnce } from './runner';
import { createBrowserAgentTransport } from './transport';

it('regression: a browser dispatch without a pin reaches the shared stream as Auto', async () => {
  const stream = vi.fn(async () => ({ text: 'done', toolCalls: [], finishReason: 'stop' }));
  const request = vi.fn(async (path: string) => {
    if (path.endsWith('/claim')) return { dispatch: { dispatchId: 'id', model: ' ', role: 'agent', input: 'task' } };
    if (path.endsWith('/result')) return {};
    throw new Error('Unexpected gateway call');
  });
  const transport = createBrowserAgentTransport({ request: request as never, stream });
  expect(await runOnce(transport)).toBe('completed');
  expect(stream).toHaveBeenCalledWith({ messages: [{ role: 'user', content: 'task' }] });
  expect(request).toHaveBeenCalledTimes(2);
});

it('regression: a local coding pin stays explicit and truncated output cannot become a patch', async () => {
  const stream = vi.fn(async () => ({ text: 'partial', toolCalls: [], finishReason: 'length' }));
  const request = vi.fn();
  const transport = createBrowserAgentTransport({ request, stream });
  const model = 'local/bfi/bonsai-1.7b-q1_0';
  await expect(transport.callModel({ ...dispatchModel(model), prompt: 'edit' })).rejects.toThrow(/Incomplete/);
  expect(stream).toHaveBeenCalledWith(expect.objectContaining({ model, modelStrict: true }));
  expect(request).not.toHaveBeenCalled();
});
