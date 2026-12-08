import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useRef, useState } from 'react';
import { APP_KIT_EXTRAS_FIELD, APP_KIT_FIELD } from '@/lib/canvasSessionApp';
import type { CanvasProposalStage } from '@/domains/canvas/application/CanvasProposalStage';
import type { CreationFlowNode } from '../CreationNode';

const createCanvasBuild = vi.hoisted(() => vi.fn());
vi.mock('@/lib/canvasBuild', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/canvasBuild')>()),
  createCanvasBuild,
}));
vi.mock('@/lib/workspace/workspaceFileStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/workspace/workspaceFileStore')>()),
  serverFileStore: () => ({ id: 900, kind: 'server', write: vi.fn().mockResolvedValue(undefined) }),
}));

import { useCanvasSessionApp } from './useCanvasSessionApp';

const stage = {
  createObject: () => ({ id: `build-${Math.random()}`, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'build', title: 'Build' } }),
} as unknown as CanvasProposalStage;

const ideProject = {
  id: 42, publicId: 'p', name: 'App', modality: 'designer', status: 'active', containerProjectId: null, containerName: null,
  storageProjectId: 900, storageProjectPublicId: 's', storageProjectKey: 'K', workflowDefinitionId: null, createdAt: '', updatedAt: '',
};

function renderBoard() {
  return renderHook(({ persistence }: { persistence: 'local' | 'server' }) => {
    const [nodes, setNodes] = useState<CreationFlowNode[]>([]);
    const nodesRef = useRef(nodes);
    nodesRef.current = nodes;
    const placeAppendedRef = useRef((_current: readonly CreationFlowNode[], additions: readonly CreationFlowNode[]) => [...additions]);
    return { nodes, session: useCanvasSessionApp({ nodes, nodesRef, setNodes, stage, placeAppendedRef, persistence }) };
  }, { initialProps: { persistence: 'local' as 'local' | 'server' } });
}

describe('promoting a browser-held app to an account', () => {
  it('regression: the kit AND its extras are remembered, and passed to createCanvasBuild when the board becomes durable', async () => {
    createCanvasBuild.mockReset();
    createCanvasBuild.mockResolvedValue(ideProject);
    const hook = renderBoard();
    await act(async () => {
      await hook.result.current.session.createApp({ title: 'Shop', modality: 'designer', kitId: 'react-node', extras: ['growth-workforce'] });
    });
    const data = hook.result.current.nodes[0]!.data as Record<string, unknown>;
    expect(data[APP_KIT_FIELD]).toBe('react-node');
    expect(data[APP_KIT_EXTRAS_FIELD]).toEqual(['growth-workforce']);

    hook.rerender({ persistence: 'server' });
    await waitFor(() => expect(createCanvasBuild).toHaveBeenCalledTimes(1));
    expect(createCanvasBuild).toHaveBeenCalledWith(expect.objectContaining({ kitId: 'react-node', extras: ['growth-workforce'] }));
  });

  it('an app without extras promotes with none', async () => {
    createCanvasBuild.mockReset();
    createCanvasBuild.mockResolvedValue(ideProject);
    const hook = renderBoard();
    await act(async () => {
      await hook.result.current.session.createApp({ title: 'Shop', modality: 'designer', kitId: 'react-node' });
    });
    expect((hook.result.current.nodes[0]!.data as Record<string, unknown>)[APP_KIT_EXTRAS_FIELD]).toBeUndefined();
    hook.rerender({ persistence: 'server' });
    await waitFor(() => expect(createCanvasBuild).toHaveBeenCalledTimes(1));
    expect(createCanvasBuild.mock.calls[0]![0]).toMatchObject({ kitId: 'react-node' });
    expect(createCanvasBuild.mock.calls[0]![0].extras ?? []).toEqual([]);
  });
});
