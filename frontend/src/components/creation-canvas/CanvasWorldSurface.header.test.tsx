// @vitest-environment jsdom
/** The web Canvas has ONE header (its top bar), and an opened app has its own object panel. */
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({ props: undefined as Record<string, unknown> | undefined }));

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('') }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

vi.mock('@builderforce/knowledge-graph-view', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-graph-view')>()),
  KnowledgeGraphView: () => <canvas data-testid="world-graph" />,
  AgentWorldSurface: (props: Record<string, unknown>) => {
    seen.props = props;
    return <div data-testid="agent-world-surface" />;
  },
}));

vi.mock('@builderforce/knowledge-browser', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-browser')>()),
  createKnowledgeSource: () => ({ dispose: vi.fn() }),
}));

import { CanvasWorldSurface } from './CanvasWorldSurface';
import { useWorldHeaderToolsMount, WorldHeaderToolsProvider } from './chrome/worldHeaderTools';

/** What the top bar does while the World is on screen: it marks where the World's tools go. */
function TopBarMount() {
  const mount = useWorldHeaderToolsMount();
  return <div ref={mount} data-testid="top-bar-tools" />;
}

describe('CanvasWorldSurface header and object panel', () => {
  it('regression: under the canvas top bar the World draws no header row of its own; its tools go into the bar', () => {
    const view = render(<WorldHeaderToolsProvider><TopBarMount /><CanvasWorldSurface projectId={7} /></WorldHeaderToolsProvider>);
    expect(seen.props?.header).toEqual({ tools: view.getByTestId('top-bar-tools') });
  });

  it('regression: with no top bar (no provider, or a lens without the bar) the World keeps its own header row', () => {
    render(<CanvasWorldSurface projectId={7} />);
    expect(seen.props?.header).toBe('shell');
    render(<WorldHeaderToolsProvider><CanvasWorldSurface projectId={7} /></WorldHeaderToolsProvider>);
    expect(seen.props?.header).toBe('shell');
  });

  it('regression: the opened app is the World\'s ONE object panel (no Agent / Object / Events strip), drawn from its object view', () => {
    const objectView = { title: 'App', running: false, onClose: vi.fn(), bodySlot: vi.fn() };
    render(<CanvasWorldSurface projectId={7} objectView={objectView} />);
    expect(seen.props?.objectView).toBe(objectView);
    expect(seen.props?.objectPanel).toBeUndefined();
    expect((seen.props?.tabPanels as { selected?: unknown }).selected).toBeUndefined();
    expect(seen.props?.widePanel).toBeUndefined();
    expect(seen.props?.focusTab).toBeUndefined();
  });

  it('regression: with nothing opened there is no object panel', () => {
    render(<CanvasWorldSurface projectId={7} />);
    expect(seen.props?.objectPanel).toBeUndefined();
    expect(seen.props?.objectView).toBeUndefined();
    expect(seen.props?.widePanel).toBeUndefined();
  });
});
