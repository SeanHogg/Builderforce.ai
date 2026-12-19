import { describe, expect, it, vi } from 'vitest';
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

/** The canvas opts into the assembled opening, so a code-capable owner turn reads the engineering standards (D8 §2.2). */
describe('the canvas request opts into the assembled opening', () => {
  it('regression: every canvas request carries an empty opening, owner and clone child alike', () => {
    expect(buildCanvasBrainRequest(input()).opening).toEqual({});
    expect(buildCanvasBrainRequest(input({ childStandards: 'STANDARDS', agentFlow: 'FLOW' })).opening).toEqual({});
  });

  it('regression: the opening carries no fields, so the canvas block stays the host prompt (gates, rules, persona are not the canvas\'s)', () => {
    expect(Object.keys(buildCanvasBrainRequest(input({ agentFlow: 'FLOW' })).opening ?? { missing: true })).toEqual([]);
  });
});
