import { describe, expect, it, vi } from 'vitest';
import { newCanvasTurnState } from '@/lib/canvasTurnState';
import { buildCanvasBrainRequest, canvasSystemBlock, type CanvasBrainRequestInput } from './canvasBrainRequest';

vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-brain-embedded')>()),
  resolveBrainStream: () => async () => ({ text: 'config', toolCalls: [], finishReason: 'stop' }),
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

describe('a code / review clone child\'s standards on the canvas request', () => {
  it('regression: they open the system prompt, ahead of the canvas block and the flow directive', () => {
    const request = buildCanvasBrainRequest(input({ childStandards: 'STANDARDS', agentFlow: 'FLOW' }));
    expect(request.resolvedSystemPrompt).toBe(`STANDARDS\n\n${canvasSystemBlock(input())}\n\nFLOW`);
  });

  it('regression: any other turn (no standards) keeps the canvas block, then the flow directive, as before', () => {
    expect(buildCanvasBrainRequest(input({ agentFlow: 'FLOW' })).resolvedSystemPrompt).toBe(`${canvasSystemBlock(input())}\n\nFLOW`);
    expect(buildCanvasBrainRequest(input()).resolvedSystemPrompt).toBe(canvasSystemBlock(input()));
  });
});
