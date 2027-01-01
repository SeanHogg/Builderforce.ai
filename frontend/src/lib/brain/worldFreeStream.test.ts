import { beforeEach, expect, it, vi } from 'vitest';
import { worldRunStream } from './worldRunStream';

const device = vi.hoisted(() => ({
  fetch: vi.fn(), probe: vi.fn(), handoff: vi.fn(), connected: vi.fn(), remote: vi.fn(),
  scope: 'tenant-A/project-7', grant: true, preference: 'free', chosen: true,
}));
vi.mock('../localFirst/webInferenceMode', () => ({ webSignedIn: () => true }));
vi.mock('../localFirst/webRequestGate', () => ({
  webInferencePolicyFor: () => ({ chosen: device.chosen, mode: 'hybrid', snapshot: { gatewayInference: true } }),
}));
vi.mock('../localFirst/worldFreeConsent', () => ({
  worldFreeConsent: () => device.grant,
  worldConsentScope: () => device.scope,
  worldAutoPreference: () => device.preference,
  reportWorldFreeHandoff: device.handoff,
}));
vi.mock('./localFirst', () => ({
  webLocalSuccess: undefined,
  browserPageEngines: () => ({ fetch: () => device.fetch, probe: device.probe }),
  refuseNetwork: async () => { throw new Error('refused'); },
  createBrowserLocalFirstStream: () => async () => ({ text: 'device only', toolCalls: [], finishReason: 'stop' }),
}));

const config = {
  transport: { baseUrl: 'https://gateway.invalid', defaultModel: 'paid/model', getToken: () => 'test', fetch: device.remote },
  stream: device.connected,
};
const call = { messages: [{ role: 'user' as const, content: 'Inspect the selected object' }], maxTokens: 64 };
const model = { ref: 'local/bfi/test', provider: 'bfi', model: 'test', tools: true, contextTokens: 8192 };
const probe = { provider: 'bfi', endpoint: { baseUrl: 'http://bfi.local' }, reachable: true, models: [model] };
const completion = (content: string, free = false) => new Response(
  `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`,
  { headers: { 'content-type': 'text/event-stream', ...(free ? { 'x-builderforce-funding': 'free-only' } : {}) } },
);
const run = () => worldRunStream(config, { projectId: 7 });

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(device, { grant: true, chosen: true, preference: 'free', scope: 'tenant-A/project-7' });
  device.probe.mockResolvedValue([probe]);
  device.fetch.mockImplementation(async () => completion('local'));
  device.remote.mockImplementation(async () => completion('free', true));
});

it('regression: a fitting World prompt uses the page without gateway traffic', async () => {
  expect((await run()(call)).text).toBe('local');
  expect(device.fetch).toHaveBeenCalledTimes(1);
  expect(device.remote).not.toHaveBeenCalled();
  expect(device.connected).not.toHaveBeenCalled();
  expect(device.handoff).not.toHaveBeenCalled();
});

it('regression: an oversized required prompt skips local decode and reaches only the free route', async () => {
  const request = { ...call, messages: [{ role: 'user' as const, content: 'x'.repeat(65536) }], model: 'paid/suggestion' };
  expect((await run()(request)).text).toBe('free');
  expect(device.fetch).not.toHaveBeenCalled();
  expect(device.remote).toHaveBeenCalledTimes(1);
  const [url, init] = device.remote.mock.calls[0]!;
  expect(url).toBe('https://gateway.invalid/llm/v1/free/chat/completions');
  expect(init.redirect).toBe('error');
  expect(JSON.parse(init.body)).toMatchObject({ metadata: { projectId: 7 } });
  expect(JSON.parse(init.body)).not.toHaveProperty('model');
  expect(device.handoff).toHaveBeenCalledWith(7, 'workload');
  expect(device.connected).not.toHaveBeenCalled();
});

it('regression: a failed local attempt before output can hand off once', async () => {
  device.fetch.mockResolvedValue(new Response('unavailable', { status: 503 }));
  expect((await run()(call)).text).toBe('free');
  expect(device.handoff).toHaveBeenCalledWith(7, 'local-failure');
  expect(device.remote).toHaveBeenCalledTimes(1);
});

it('regression: images and recognizable secrets in tool results stay on the device', async () => {
  device.probe.mockResolvedValue([]);
  const stream = run();
  await expect(stream({ messages: [{ role: 'user', content: [
    { type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } },
  ] }] })).rejects.toThrow();
  await expect(stream({ messages: [...call.messages, {
    role: 'tool', tool_call_id: 't', content: JSON.stringify({ password: 'example' }),
  }] })).rejects.toThrow();
  expect(device.remote).not.toHaveBeenCalled();
  expect(device.handoff).not.toHaveBeenCalled();
});

it('regression: an unconfirmed or exhausted Free response fails without regular Hybrid fallback', async () => {
  device.probe.mockResolvedValue([]);
  device.remote.mockResolvedValueOnce(completion('unconfirmed')).mockResolvedValueOnce(new Response('', { status: 429 }));
  await expect(run()(call)).rejects.toThrow();
  await expect(run()(call)).rejects.toThrow();
  expect(device.connected).not.toHaveBeenCalled();
  expect(device.remote).toHaveBeenCalledTimes(2);
  expect(device.handoff).toHaveBeenCalledWith(7, 'device-unavailable');
});

it('regression: account replacement during preflight prevents egress and latches device only', async () => {
  const stream = run();
  device.probe.mockImplementation(async () => { device.scope = 'tenant-B/project-7'; return []; });
  await expect(stream(call)).rejects.toThrow();
  device.scope = 'tenant-A/project-7';
  expect((await stream(call)).text).toBe('device only');
  expect(device.remote).not.toHaveBeenCalled();
  expect(device.connected).not.toHaveBeenCalled();
});

it('regression: no saved mode, disabled Auto or revoked permission cannot become unrestricted Hybrid', async () => {
  const stream = run();
  device.grant = false;
  expect((await stream(call)).text).toBe('device only');
  device.preference = 'device';
  expect((await run()(call)).text).toBe('device only');
  device.preference = '';
  device.chosen = false;
  expect((await run()(call)).text).toBe('device only');
  expect(device.connected).not.toHaveBeenCalled();
});

it('regression: Free Auto refuses generated hard pins, BYO pool and mismatched projects', async () => {
  const stream = run();
  await expect(stream({ ...call, modelStrict: true, model: 'paid/retry' })).rejects.toThrow();
  await expect(stream({ ...call, routingMode: 'byo_pool' })).rejects.toThrow();
  await expect(stream({ ...call, metadata: { projectId: 9 } })).rejects.toThrow();
  expect(device.remote).not.toHaveBeenCalled();
  expect(device.connected).not.toHaveBeenCalled();
});

it('regression: Auto consent never reroutes explicit selections or guest transport', async () => {
  device.connected.mockResolvedValue({ text: 'explicit', toolCalls: [], finishReason: 'stop' });
  const pinned = worldRunStream(config, { projectId: 7, model: 'vendor/model', modelStrict: true });
  expect((await pinned({ ...call, model: 'vendor/model', modelStrict: true })).text).toBe('explicit');
  const guest = worldRunStream(config, { projectId: 7, persistence: 'local' });
  expect((await guest(call)).text).toBe('device only');
  const local = worldRunStream(config, { projectId: 7, model: 'local/bfi/test', modelStrict: true });
  expect((await local(call)).text).toBe('device only');
  expect(device.remote).not.toHaveBeenCalled();
});
