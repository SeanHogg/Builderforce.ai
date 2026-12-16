import { describe, expect, it, vi } from 'vitest';
import { newCanvasTurnState } from '@/lib/canvasTurnState';
import { buildCanvasBrainRequest, type CanvasBrainRequestInput } from './canvasBrainRequest';

const configStream = vi.hoisted(() => vi.fn(async () => ({ text: 'config', toolCalls: [], finishReason: 'stop' })));
vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-brain-embedded')>()),
  resolveBrainStream: () => configStream,
}));
vi.mock('@/lib/brain/runtime', () => ({ brainConfig: {} }));
vi.mock('@/lib/brain/guestRuntime', () => ({ guestBrainConfig: {} }));
vi.mock('@/lib/brain/onDeviceTasks', () => ({ browserOnDeviceTasks: () => undefined }));
vi.mock('@/lib/brain/webRunOutcome', () => ({ reportWebRunOutcome: async () => undefined }));

function input(overrides: Partial<CanvasBrainRequestInput> = {}): CanvasBrainRequestInput {
  const notices = {} as CanvasBrainRequestInput['state']['notices'];
  return {
    prompt: 'p',
    canvasSnapshot: '',
    persistence: 'local',
    catalog: { actions: [], wireToolNames: [] },
    state: newCanvasTurnState({ prompt: 'p', notices, actions: [], canvasSnapshot: '' }),
    history: [],
    effort: 'balanced',
    thinking: false,
    autoApprove: () => false,
    runPersistence: { sendMessages: async () => [] },
    afterSettle: () => undefined,
    ...overrides,
  };
}

describe('the canvas request model port (the pipeline bench seam)', () => {
  it('regression: without a stream the request streams through the config, exactly as before', async () => {
    await buildCanvasBrainRequest(input()).stream({ messages: [] } as never);
    expect(configStream).toHaveBeenCalledTimes(1);
  });

  it('regression: a bench stream replaces only the model port', async () => {
    configStream.mockClear();
    const bench = vi.fn(async () => ({ text: 'bench', toolCalls: [], finishReason: 'stop' }));
    const request = buildCanvasBrainRequest(input({ stream: bench as never }));
    await request.stream({ messages: [] } as never);
    expect(bench).toHaveBeenCalledTimes(1);
    expect(configStream).not.toHaveBeenCalled();
    expect(request.entryPoint).toBe('canvas');
  });
});
