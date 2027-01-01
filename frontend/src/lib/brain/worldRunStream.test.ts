import { beforeEach, expect, it, vi } from 'vitest';
import { worldRunStream } from './worldRunStream';

const policy = vi.hoisted(() => ({ gatewayInference: false }));
vi.mock('../localFirst/webInferenceMode', () => ({ webSignedIn: () => true }));
vi.mock('../localFirst/webRequestGate', () => ({ webInferencePolicyFor: () => ({ snapshot: policy }) }));
vi.mock('./localFirst', () => ({
  createBrowserLocalFirstStream: (_: unknown, constraint: { deviceOnly: boolean }) =>
    async () => ({ text: constraint.deviceOnly ? 'device' : 'unsafe', toolCalls: [], finishReason: 'stop' }),
}));

const config = {
  transport: { baseUrl: 'https://gateway.invalid', getToken: () => 'test' },
  stream: vi.fn(async () => ({ text: 'connected', toolCalls: [], finishReason: 'stop' })),
};
const call = { messages: [{ role: 'user' as const, content: 'Inspect the selected component' }] };

beforeEach(() => { policy.gatewayInference = false; config.stream.mockClear(); });

it('regression: Agent World binds device-only before the first model request, even across login', async () => {
  const run = worldRunStream(config);
  policy.gatewayInference = true;
  expect((await run(call)).text).toBe('device');
  expect(config.stream).not.toHaveBeenCalled();
  expect((await worldRunStream(config)(call)).text).toBe('connected');
});

it('regression: a revoked gateway grant stays revoked for later tool rounds', async () => {
  policy.gatewayInference = true;
  const run = worldRunStream(config);
  expect((await run(call)).text).toBe('connected');
  policy.gatewayInference = false;
  expect((await run(call)).text).toBe('device');
  policy.gatewayInference = true;
  expect((await run(call)).text).toBe('device');
  expect(config.stream).toHaveBeenCalledTimes(1);
});
