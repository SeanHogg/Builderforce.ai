// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));

import { useCanvasObjectPlacement, type UseCanvasObjectPlacementDeps } from './useCanvasObjectPlacement';

const at = '2026-12-08T00:00:00.000Z';

describe('useCanvasObjectPlacement — a new chat node copies the transcript', () => {
  it('regression: `/` command rows (the host\'s conversation) are not copied into the chat node\'s messages', () => {
    let nodes: Array<{ data: { messages?: Array<{ role: string; content: string }> } }> = [];
    const deps = {
      canEdit: true, cardsEditable: true, connectionKind: 'reference', flowRef: { current: null }, localizedTourDefaults: () => ({}), nodes: [],
      openNodeInspector: vi.fn(), placeAppendedRef: { current: (_: unknown, additions: unknown[]) => additions },
      sessionId: 's1', setEdges: vi.fn(), setNodes: (update: (current: never[]) => never[]) => { nodes = update([]) as never; },
      setNotice: vi.fn(), setObjectPicker: vi.fn(), setPrompt: vi.fn(), setSelectedId: vi.fn(), setSelectedIds: vi.fn(),
      t: ((key: string) => key) as never, tStep: ((key: string) => key) as never,
      timeline: [
        { clientMessageId: 'a', messageRole: 'user', body: '/help', createdAt: at, metadata: { composerCommand: { kind: 'input', jobId: 'j1' } } },
        { clientMessageId: 'b', messageRole: 'assistant', body: 'Commands: /help', createdAt: at, metadata: { composerCommand: { kind: 'reply', jobId: 'j1' } } },
        { clientMessageId: 'c', messageRole: 'user', body: 'Plan the launch', createdAt: at },
      ],
    } as unknown as UseCanvasObjectPlacementDeps;
    const { result } = renderHook(() => useCanvasObjectPlacement(deps));
    result.current.appendAtCenter('chat');
    expect(nodes[0]!.data.messages!.map((message) => message.content)).toEqual(['Plan the launch']);
  });
});
