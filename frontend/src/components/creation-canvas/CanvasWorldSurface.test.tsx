// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({ props: undefined as Record<string, unknown> | undefined, search: 'chat=7' }));

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(seen.search) }));

vi.mock('@builderforce/knowledge-graph-view', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-graph-view')>()),
  KnowledgeGraphView: () => <canvas data-testid="world-graph" />,
  AgentWorldSurface: (props: { stage?: unknown; chats?: unknown; agents?: unknown; replay?: unknown; initialTab?: unknown }) => {
    seen.props = props;
    return <div data-testid="agent-world-surface">{props.stage as never}</div>;
  },
  focusFromViewSpec: (spec: { chat?: string; agents?: string[]; replay?: { mode: string; commit?: string } } | null) => ({
    chats: spec?.chat ? [{ id: spec.chat, title: spec.chat, watching: true }] : [],
    agents: (spec?.agents ?? []).map((id) => ({ id, title: id })),
    replay: spec?.replay,
    initialTab: spec?.chat ? 'chats' : 'needsYou',
  }),
}));

vi.mock('@builderforce/knowledge-browser', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-browser')>()),
  createKnowledgeSource: () => ({ dispose: vi.fn() }),
}));

vi.mock('@/lib/knowledge/knowledgeChipRoute', () => ({
  knowledgeViewFromQuery: (search: string) => {
    const chat = new URLSearchParams(search).get('chat');
    return chat ? { chat, agents: ['bob'], replay: { mode: 'commit', commit: 'abc' } } : undefined;
  },
}));

import { CanvasWorldSurface } from './CanvasWorldSurface';

describe('CanvasWorldSurface', () => {
  it('mounts the knowledge graph as the stage of the one shell', () => {
    const view = render(<CanvasWorldSurface projectId={7} onExit={() => undefined} />);
    expect(view.getByTestId('agent-world-surface')).toBeTruthy();
    expect(view.getByTestId('canvas-knowledge-surface')).toBeTruthy();
    expect(seen.props?.chats).toEqual([{ id: '7', title: '7', watching: true }]);
    expect(seen.props?.agents).toEqual([{ id: 'bob', title: 'bob' }]);
    expect(seen.props?.replay).toEqual({ mode: 'commit', commit: 'abc' });
    expect(seen.props?.initialTab).toBe('chats');
  });

  it('applies new knowledge links on the same World and returns to live in the room', () => {
    const view = render(<CanvasWorldSurface projectId={7} reading="room" />);
    expect(seen.props?.replay).toEqual({ mode: 'live' });
    seen.search = 'chat=8';
    view.rerender(<CanvasWorldSurface projectId={7} reading="knowledge" />);
    expect(seen.props?.chats).toEqual([{ id: '8', title: '8', watching: true }]);
    expect(seen.props?.replay).toEqual({ mode: 'commit', commit: 'abc' });
    view.rerender(<CanvasWorldSurface projectId={7} reading="room" />);
    expect(seen.props?.replay).toEqual({ mode: 'live' });
  });
  it('regression: opening World on a local board leaves the shared 3D stage in charge and parks the room designer until requested', () => {
    const view = render(<CanvasWorldSurface projectId={null} reading="room" roomDesigner={<div data-testid="room-designer" />} />);
    expect(seen.props?.stage).toBeNull();
    expect(view.queryByTestId('room-designer')).toBeNull();
    expect(seen.props?.placePanels).toBeDefined();
  });

});
