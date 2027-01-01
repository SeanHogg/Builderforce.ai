import { expect, it, vi } from 'vitest';
import { createBrowserLocalFirstStream } from './localFirst';

const policy = vi.hoisted(() => ({ mode: 'specific', snapshot: { gatewayInference: true } }));
vi.mock('../localFirst/platformPolicy', () => ({
  bootWebPlatformPolicy: vi.fn(), webSignedIn: () => true, webInferencePolicyFor: () => policy,
}));
vi.mock('../apiClient', () => ({ apiRequest: vi.fn() }));
vi.mock('./failoverContext', () => ({
  webFailoverPolicy: () => ({ mode: 'none', candidates: [], notify: false, byoVendors: ['openai'] }),
}));

const messages = [{ role: 'user' as const, content: 'hello' }];

it.each(['openai/test', 'local/ollama/test'])('regression: a device-only World run refuses %s before network access', async model => {
  policy.mode = 'hybrid';
  const fetch = vi.fn();
  const stream = createBrowserLocalFirstStream({ baseUrl: 'https://gateway.invalid', getToken: () => 'test', fetch }, { deviceOnly: true });
  await expect(stream({ messages, model, modelStrict: true })).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

function browser() {
  const bodies: Record<string, unknown>[] = [];
  const stream = createBrowserLocalFirstStream({
    baseUrl: 'https://gateway.invalid', getToken: () => 'test',
    fetch: async (_, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json({ model: 'openai/test', choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] });
    },
  });
  return { stream, bodies };
}

it.each(['hybrid', 'specific'])('keeps %s connected-account calls restricted on the wire', async mode => {
  policy.mode = mode;
  const { stream, bodies } = browser();
  await stream({ messages, routingMode: 'byo_pool' });
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatchObject({ routingMode: 'byo_pool', byoVendors: ['openai'] });
  expect(bodies[0]?.model).toBeUndefined();
});

it('keeps an explicit Specific pick strict on the wire', async () => {
  policy.mode = 'specific';
  const { stream, bodies } = browser();
  await stream({ messages, model: 'openai/test', modelStrict: true });
  expect(bodies[0]).toMatchObject({ model: 'openai/test', strict: true });
});
