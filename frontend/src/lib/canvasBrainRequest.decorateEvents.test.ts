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

describe('the canvas request event-sink seam (the pipeline bench seam)', () => {
  it('regression: with decorateEvents omitted the canvas request carries no decorateEvents key', () => {
    expect('decorateEvents' in buildCanvasBrainRequest(input())).toBe(false);
  });

  it('passes decorateEvents through to the request when it is set', () => {
    const decorateEvents: NonNullable<CanvasBrainRequestInput['decorateEvents']> = (events) => events;
    expect(buildCanvasBrainRequest(input({ decorateEvents })).decorateEvents).toBe(decorateEvents);
  });
});
