import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/creationCanvasAi', () => ({ runCreationCanvasAi: vi.fn() }));
vi.mock('../canvasNodeHelpers', () => ({ newNode: vi.fn(), specBoardOf: vi.fn() }));
vi.mock('../creationObjectRegistry', () => ({ creationObjectDefinition: vi.fn() }));
vi.mock('../canvasAgentTest', () => ({ scoreAgentTestResponse: vi.fn() }));

import { agentTestRunKey } from './useCanvasAgentTesting';

describe('agentTestRunKey', () => {
  it('regression: two runs of the same agent get different keys, so a re-run carries no earlier transcript', () => {
    expect(agentTestRunKey('agent-1')).not.toBe(agentTestRunKey('agent-1'));
  });

  it('names the agent so a stuck run is traceable', () => {
    expect(agentTestRunKey('agent-1')).toMatch(/^canvas-test:agent-1:/);
  });
});
