import { beforeEach, describe, expect, it, vi } from 'vitest';

const captured = vi.hoisted(() => ({ request: undefined as Record<string, unknown> | undefined }));

vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-brain-embedded')>()),
  startRun: vi.fn(async (_key: string, request: Record<string, unknown>) => { captured.request = request; return 'joined'; }),
  resolveBrainStream: () => async () => ({ text: '', toolCalls: [], finishReason: 'stop' }),
}));
vi.mock('@/lib/canvasToolCatalog', () => ({ loadCanvasToolCatalog: async () => ({ actions: [], wireToolNames: [] }) }));
vi.mock('@/lib/brain/runtime', () => ({ brainConfig: {} }));
vi.mock('@/lib/brain/guestRuntime', () => ({ guestBrainConfig: {} }));
vi.mock('@/lib/brain/onDeviceTasks', () => ({ browserOnDeviceTasks: () => undefined }));
vi.mock('@/lib/brain/webRunOutcome', () => ({ reportWebRunOutcome: async () => undefined }));

import { runCreationCanvasAi } from './creationCanvasAi';

const base = {
  prompt: 'review it',
  runKey: 'canvas:s:child:1',
  canvasSnapshot: 'snapshot',
  persistence: 'local' as const,
  canvasActions: [],
  notices: {} as never,
  effort: 'balanced' as const,
  thinking: false,
};

beforeEach(() => { captured.request = undefined; });

describe('runCreationCanvasAi: an Agent Flow child\'s exclusion', () => {
  it('regression: excludeModels, the binding and the served-model callback are handed to the shared run', async () => {
    const onExcludedModelServed = vi.fn();
    const childLineage = { parentRunId: 'canvas:m1:brain', owner: 'Brain', depth: 1 };
    await runCreationCanvasAi({ ...base, childLineage, excludeModels: ['w/writer'], excludeModelsBinding: true, onExcludedModelServed });
    expect(captured.request?.childLineage).toEqual(childLineage);
    expect(captured.request).toMatchObject({ excludeModels: ['w/writer'], excludeModelsBinding: true, onExcludedModelServed });
  });

  it('regression: the agentFlow directive is handed to the shared run\'s system block', async () => {
    await runCreationCanvasAi({ ...base, agentFlow: 'FLOW DIRECTIVE' });
    expect(String(captured.request?.resolvedSystemPrompt)).toContain('FLOW DIRECTIVE');
  });

  it('a turn without them carries none', async () => {
    await runCreationCanvasAi({ ...base });
    expect(captured.request).not.toHaveProperty('excludeModels');
    expect(captured.request).not.toHaveProperty('excludeModelsBinding');
  });
});
