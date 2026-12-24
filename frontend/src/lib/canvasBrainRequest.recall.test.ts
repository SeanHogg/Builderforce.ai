import { describe, expect, it, vi } from 'vitest';
import type { RecallSource } from '@builderforce/agent-run';
import { newCanvasTurnState } from '@/lib/canvasTurnState';
import { buildCanvasBrainRequest, type CanvasBrainRequestInput } from './canvasBrainRequest';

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
    persistence: 'server',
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

describe('the canvas request knowledge recall (OWN-G010)', () => {
  it('regression: the canvas binds BrainRunRequest.recall when the surface hands it one', () => {
    const recall: RecallSource = { recall: async () => [] };
    expect(buildCanvasBrainRequest(input({ recall })).recall).toBe(recall);
  });

  it('carries no recall key when the surface has none (a local board)', () => {
    expect('recall' in buildCanvasBrainRequest(input({ persistence: 'local' }))).toBe(false);
  });
});
