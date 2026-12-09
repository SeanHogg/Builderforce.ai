import { describe, expect, it } from 'vitest';
import { creationObjectAiContext } from './creationObjectContext';
import type { CreationNodeData } from './types';

describe('the model-facing snapshot derives an agent status', () => {
  it('regression: a configured agent reads Ready in the snapshot, not the stored "Needs setup"', () => {
    const context = creationObjectAiContext({ kind: 'agent', title: 'Ada', status: 'Needs setup', instructions: 'Answer support questions.' } as CreationNodeData);
    expect(context.status).toBe('Ready');
  });

  it('regression: an unconfigured agent reads Needs setup, and a chosen status passes through', () => {
    expect(creationObjectAiContext({ kind: 'agent', title: 'Ada', status: 'Ready', instructions: '', personality: '' } as CreationNodeData).status).toBe('Needs setup');
    expect(creationObjectAiContext({ kind: 'agent', title: 'Ada', status: 'Tested', instructions: 'x' } as CreationNodeData).status).toBe('Tested');
  });
});
