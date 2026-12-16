// @vitest-environment jsdom
/** The web Canvas has ONE header (its top bar), and an opened app is the Selected tab's object panel, not an "Agent" sub-tab. */
import { render } from '@testing-library/react';
import { isValidElement, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({ props: undefined as Record<string, unknown> | undefined }));

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('') }));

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
    expect(seen.props?.widePanel).toBe(true);
    expect(seen.props?.focusTab).toEqual({ tab: 'selected', nonce: 0 });
  });

  it('regression: an object-scoped runtime is the object panel\'s content, a flex slot', () => {
    render(<CanvasWorldSurface projectId={7} objectContent={<p>page</p>} />);
    const panel = seen.props?.objectPanel as ReactElement<{ className?: string }>;
    expect(isValidElement(panel)).toBe(true);
    expect(panel.props.className).toBe('aw-object-slot');
    expect(seen.props?.objectView).toBeUndefined();
  });

  it('regression: with nothing opened there is no object panel', () => {
    render(<CanvasWorldSurface projectId={7} />);
    expect(seen.props?.objectPanel).toBeUndefined();
    expect(seen.props?.widePanel).toBe(false);
  });
});
