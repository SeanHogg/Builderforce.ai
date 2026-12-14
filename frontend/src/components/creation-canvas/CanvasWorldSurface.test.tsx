// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({ props: undefined as Record<string, unknown> | undefined }));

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
  knowledgeViewFromQuery: () => ({ chat: '7', agents: ['bob'], replay: { mode: 'commit', commit: 'abc' } }),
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
});
