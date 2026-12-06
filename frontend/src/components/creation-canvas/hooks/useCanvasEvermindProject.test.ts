import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useCanvasEvermindProject } from './useCanvasEvermindProject';
import type { CreationFlowNode } from '../CreationNode';

const node = (id: string, data: Record<string, unknown>) => ({ id, data }) as unknown as CreationFlowNode;

describe('useCanvasEvermindProject', () => {
  it('is null when the board references no project', () => {
    const nodes = [node('a', { kind: 'note' })];
    const { result } = renderHook(() => useCanvasEvermindProject(nodes, [], new Set()));
    expect(result.current).toBeNull();
  });

  it('reads a project card', () => {
    const nodes = [node('a', { kind: 'project', projectId: '7' })];
    const { result } = renderHook(() => useCanvasEvermindProject(nodes, [], new Set()));
    expect(result.current).toBe(7);
  });

  it('regression: a scoped node wins over the rest of the board', () => {
    const scoped = node('s', { kind: 'note', sourceProjectId: 9 });
    const other = node('o', { kind: 'project', projectId: '7' });
    const { result } = renderHook(() => useCanvasEvermindProject([scoped, other], [scoped], new Set(['s'])));
    expect(result.current).toBe(9);
  });
});
