// @vitest-environment jsdom
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { useCanvasBoard } from '../canvasBoardContext';
import { CanvasTestProviders } from '../testing/CanvasTestProviders';
import { useCanvasObjectPlacement, type UseCanvasObjectPlacementDeps } from './useCanvasObjectPlacement';

const at = '2026-12-08T00:00:00.000Z';
/** A server board starts empty, so the only node on it is the one the hook places. */
const wrapper = ({ children }: { children: ReactNode }) => createElement(CanvasTestProviders, { sessionId: 's1', persistence: 'server' }, children);

describe('useCanvasObjectPlacement — a new chat node copies the transcript', () => {
  it('regression: `/` command rows (the host\'s conversation) are not copied into the chat node\'s messages', () => {
    const deps = {
      cardsEditable: true, connectionKind: 'reference', localizedTourDefaults: () => ({}),
      openNodeInspector: vi.fn(), setObjectPicker: vi.fn(), setPrompt: vi.fn(),
      t: ((key: string) => key) as never, tStep: ((key: string) => key) as never,
      timeline: [
        { clientMessageId: 'a', messageRole: 'user', body: '/help', createdAt: at, metadata: { composerCommand: { kind: 'input', jobId: 'j1' } } },
        { clientMessageId: 'b', messageRole: 'assistant', body: 'Commands: /help', createdAt: at, metadata: { composerCommand: { kind: 'reply', jobId: 'j1' } } },
        { clientMessageId: 'c', messageRole: 'user', body: 'Plan the launch', createdAt: at },
      ],
    } as unknown as UseCanvasObjectPlacementDeps;
    // The board is read from the provider the hook reads it from, so the placed node is observed where the app would see it.
    const { result } = renderHook(() => ({ placement: useCanvasObjectPlacement(deps), board: useCanvasBoard() }), { wrapper });
    act(() => { result.current.placement.appendAtCenter('chat'); });
    const messages = result.current.board.nodes[0]!.data.messages as Array<{ role: string; content: string }>;
    expect(messages.map((message) => message.content)).toEqual(['Plan the launch']);
  });
});
