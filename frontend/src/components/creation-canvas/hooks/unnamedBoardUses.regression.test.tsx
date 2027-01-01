// @vitest-environment jsdom
/** What is made from a board nobody named: its branch, its download and its first app were named after the stored English default. */
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const downloadJson = vi.hoisted(() => vi.fn());
vi.mock('@/lib/download', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/download')>()), downloadJson }));
vi.mock('@/lib/canvasHost', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/canvasHost')>()), canvasNavigate: vi.fn() }));

import { creationSessionsApi } from '@/lib/builderforceApi';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useCanvasBranching } from './useCanvasBranching';
import { useCanvasEntryApp } from './useCanvasEntryApp';
import { useCanvasHistory } from './useCanvasHistory';

const t = (key: string) => key;
const on = (title: string, persistence: 'local' | 'server') => ({
  wrapper: ({ children }: { children: ReactNode }) => (
    <CanvasTestValues
      boardState={{ title, t, branchParentId: null, mergeReview: null, viewportRef: { current: undefined } } as never}
      session={{ sessionId: 's1', persistence }}
      sessionState={{ timeline: [], checkpointName: '' } as never}
    >{children}</CanvasTestValues>
  ),
});

beforeEach(() => { downloadJson.mockClear(); });

describe('a branch', () => {
  it.each([
    ['Untitled session', 'Untitled session'],
    ['', 'Untitled session'],
    ['Budget', 'Budget — branch'],
  ])('regression: of a board called %j is sent as %j, so an unnamed board has an unnamed branch', async (title, sent) => {
    const branch = vi.spyOn(creationSessionsApi, 'branch').mockResolvedValue({ session: { id: 'b1' } } as never);
    const { result } = renderHook(useCanvasBranching, on(title, 'server'));
    await act(async () => { result.current.createBranch(); });
    expect(branch.mock.calls).toEqual([['s1', sent]]);
    branch.mockRestore();
  });
});

describe('a download', () => {
  it.each([
    ['Untitled session', 'creationCanvas.untitledSession.builderforce-canvas.json'],
    ['Budget', 'Budget.builderforce-canvas.json'],
  ])('regression: of a board called %j is the file %s', (title, file) => {
    const { result } = renderHook(useCanvasHistory, on(title, 'local'));
    act(() => { result.current.exportSession(); });
    expect(downloadJson).toHaveBeenCalledTimes(1);
    expect(downloadJson.mock.calls[0]![1]).toBe(file);
  });
});

describe('the first app', () => {
  it.each([
    ['Untitled session', 'surface.app.defaultAppTitle'],
    ['Budget', 'Budget'],
  ])('regression: on a board called %j is called %s', async (title, name) => {
    const createApp = vi.fn(async () => undefined as never);
    renderHook(() => useCanvasEntryApp({ boardLoaded: true, nodes: [], modality: 'designer', canEdit: true, createApp }), on(title, 'server'));
    await waitFor(() => expect(createApp).toHaveBeenCalledWith(expect.objectContaining({ title: name })));
  });
});
