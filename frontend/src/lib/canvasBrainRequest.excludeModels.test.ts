import { describe, expect, it, vi } from 'vitest';
import { newCanvasTurnState } from '@/lib/canvasTurnState';
import { buildCanvasBrainRequest, canvasSystemBlock, type CanvasBrainRequestInput } from './canvasBrainRequest';

vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-brain-embedded')>()),
  resolveBrainStream: () => async () => ({ text: '', toolCalls: [], finishReason: 'stop' }),
}));
vi.mock('@/lib/brain/runtime', () => ({ brainConfig: {} }));
vi.mock('@/lib/brain/guestRuntime', () => ({ guestBrainConfig: {} }));
vi.mock('@/lib/brain/onDeviceTasks', () => ({ browserOnDeviceTasks: () => undefined }));
vi.mock('@/lib/brain/webRunOutcome', () => ({ reportWebRunOutcome: async () => undefined }));

function input(overrides: Partial<CanvasBrainRequestInput> = {}): CanvasBrainRequestInput {
  const notices = {} as CanvasBrainRequestInput['state']['notices'];
  return {
    prompt: 'review it',
    canvasSnapshot: 'Board snapshot: (empty)',
    persistence: 'local',
    catalog: { actions: [], wireToolNames: [] },
    state: newCanvasTurnState({ prompt: 'review it', notices, actions: [], canvasSnapshot: 'Board snapshot: (empty)' }),
    history: [],
    effort: 'balanced',
    thinking: false,
    autoApprove: () => false,
    runPersistence: { sendMessages: async () => [] },
    afterSettle: () => undefined,
    ...overrides,
  };
}

describe('buildCanvasBrainRequest: an Agent Flow child\'s fields', () => {
  it('regression: excludeModels, its binding and the served-model callback reach the run request', () => {
    const onExcludedModelServed = vi.fn();
    const request = buildCanvasBrainRequest(input({ excludeModels: ['w/writer'], excludeModelsBinding: true, onExcludedModelServed }));
    expect(request.excludeModels).toEqual(['w/writer']);
    expect(request.excludeModelsBinding).toBe(true);
    expect(request.onExcludedModelServed).toBe(onExcludedModelServed);
  });

  it('a turn with no exclusion carries none of the fields (byte-identical to before)', () => {
    const request = buildCanvasBrainRequest(input({ excludeModels: [] }));
    expect(request).not.toHaveProperty('excludeModels');
    expect(request).not.toHaveProperty('excludeModelsBinding');
    expect(request).not.toHaveProperty('onExcludedModelServed');
  });

  it('regression: the Agent Flow directive rides the system block, after the canvas block', () => {
    const block = canvasSystemBlock(input());
    const request = buildCanvasBrainRequest(input({ agentFlow: 'FLOW DIRECTIVE' }));
    expect(request.resolvedSystemPrompt).toBe(`${block}\n\nFLOW DIRECTIVE`);
    expect(buildCanvasBrainRequest(input()).resolvedSystemPrompt).toBe(block);
  });
});
