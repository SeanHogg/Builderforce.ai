import { describe, expect, it, vi } from 'vitest';
import { type BrainActionHandlers, performBrainObjectAction } from './brainActionDispatch';
import type { CreationFlowNode } from './CreationNode';

function handlers(): BrainActionHandlers {
  return {
    compileWorkflow: vi.fn(), runWorkflow: vi.fn(), publishWebsite: vi.fn(), publishApp: vi.fn(), openBuild: vi.fn(), generateVideo: vi.fn(),
    convertObjectToDiagram: vi.fn(async () => ({ ok: true })), runCreativeAction: vi.fn(), visualizeDataset: vi.fn(), plotDataset: vi.fn(),
    profileDataset: vi.fn(), expandProject: vi.fn(), compareProjects: vi.fn(), expandMockupSet: vi.fn(), deliverMockup: vi.fn(),
    startStandup: vi.fn(), runPollAction: vi.fn(), openEvermindTraining: vi.fn(), evaluateEvermind: vi.fn(), evaluateReleaseGate: vi.fn(),
    runCardActOnObject: vi.fn(), exportArtifact: vi.fn(async () => 'exported') as unknown as BrainActionHandlers['exportArtifact'],
    setPresentMode: vi.fn(), setNotice: vi.fn(),
    t: ((key: string) => key) as unknown as BrainActionHandlers['t'],
  };
}

const node = (kind: string): CreationFlowNode => ({ id: 'n1', data: { kind } } as unknown as CreationFlowNode);

describe('performBrainObjectAction', () => {
  it('builds and runs a workflow by action', () => {
    const h = handlers();
    performBrainObjectAction(node('workflow'), { objectId: 'n1', action: 'build' }, h);
    performBrainObjectAction(node('workflow'), { objectId: 'n1', action: 'run' }, h);
    expect(h.compileWorkflow).toHaveBeenCalledWith('n1');
    expect(h.runWorkflow).toHaveBeenCalledWith('n1');
  });

  it('publishes a build app, otherwise opens it', () => {
    const h = handlers();
    performBrainObjectAction(node('build'), { objectId: 'n1', action: 'publish' }, h);
    performBrainObjectAction(node('build'), { objectId: 'n1', action: 'open' }, h);
    expect(h.publishApp).toHaveBeenCalledWith('n1');
    expect(h.openBuild).toHaveBeenCalledWith('n1');
  });

  it('regression: convert-to-diagram is routed before the creative-generator branch', async () => {
    const h = handlers();
    performBrainObjectAction(node('image'), { objectId: 'n1', action: 'convert-to-diagram' }, h);
    expect(h.convertObjectToDiagram).toHaveBeenCalledWith('n1');
    expect(h.runCreativeAction).not.toHaveBeenCalled();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.setNotice).toHaveBeenCalledWith('diagramCreatedStatus');
  });

  it('presents slides and states a missing adapter for an unknown action', () => {
    const h = handlers();
    performBrainObjectAction(node('slides'), { objectId: 'n1', action: 'present' }, h);
    expect(h.setPresentMode).toHaveBeenCalledWith(true);
    performBrainObjectAction(node('slides'), { objectId: 'n1', action: 'nope' }, h);
    expect(h.setNotice).toHaveBeenCalledWith('noticeNoDeliveryAdapter');
  });
});
