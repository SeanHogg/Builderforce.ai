import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useRef, useState } from 'react';
import { listStarterKits } from '@builderforce/ide-templates/kits';
import { MANIFEST_PATH } from '@builderforce/app-detect/manifest';
import { hasRunnableEntry } from '@/components/builder/useAutoRun';
import { sessionApps } from '@/lib/canvasSessionApp';
import { readLocalWorkspace } from '@/lib/workspace/localFileStore';
import type { CanvasProposalStage } from '@/domains/canvas/application/CanvasProposalStage';
import type { CreationFlowNode } from '../CreationNode';
import { useCanvasSessionApp } from './useCanvasSessionApp';

/** The real path from a starter kit to a running workspace's files, with no account. */
const stage = {
  createObject: () => ({ id: `build-${Math.random()}`, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'build', title: 'Build' } }),
} as unknown as CanvasProposalStage;

function renderBoard() {
  return renderHook(() => {
    const [nodes, setNodes] = useState<CreationFlowNode[]>([]);
    const nodesRef = useRef(nodes);
    nodesRef.current = nodes;
    const placeAppendedRef = useRef((_current: readonly CreationFlowNode[], additions: readonly CreationFlowNode[]) => [...additions]);
    return { nodes, session: useCanvasSessionApp({ nodes, nodesRef, setNodes, stage, placeAppendedRef, persistence: 'local' }) };
  });
}

describe('starting an app from a starter kit', () => {
  it.each(['react-node', 'angular-node', 'react'])('seeds a browser workspace with the %s kit', async (kitId) => {
    const kit = listStarterKits().find((candidate) => candidate.value === kitId)!;
    const hook = renderBoard();
    await act(async () => {
      await hook.result.current.session.createApp({ title: kit.label, modality: 'designer', kitId });
    });
    const app = sessionApps(hook.result.current.nodes)[0]!;
    expect(hook.result.current.session.app?.nodeId).toBe(app.nodeId);
    const files = await readLocalWorkspace(app.localKey!);
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['README.md', MANIFEST_PATH]));
    expect(Object.keys(files).some((path) => /^web\/(src\/)?index\.html$/.test(path))).toBe(true);
    // No root package.json or index.html: the manifest alone must start the preview.
    expect(hasRunnableEntry(Object.entries(files).map(([path, content]) => ({ path, content, type: 'file' as const })))).toBe(true);
  });
});
