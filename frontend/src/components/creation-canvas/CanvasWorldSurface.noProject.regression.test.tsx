// @vitest-environment jsdom
/** The Canvas with no project (a guest's board): the World's own empty lot with its guidance on the site sign, never a note over it. */
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ createSource: vi.fn(() => ({ dispose: vi.fn(async () => undefined) })) }));

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('') }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());
vi.mock('@builderforce/knowledge-graph-view', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-graph-view')>()),
  KnowledgeGraphView: () => <div data-testid="world-graph" />,
}));
vi.mock('@builderforce/knowledge-browser', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-browser')>()),
  createKnowledgeSource: mocks.createSource,
}));
vi.mock('@/lib/knowledge/useAgentWorldCopy', async () => {
  const copy = (await import('@/i18n/messages/en.json')).default.agentWorldShell;
  return { useAgentWorldCopy: () => copy };
});

import { CanvasWorldSurface } from './CanvasWorldSurface';

const TITLE = 'creationCanvas.surface.knowledge.noProjectTitle';
const BODY = 'creationCanvas.surface.knowledge.noProjectBody';

afterEach(() => { sessionStorage.clear(); mocks.createSource.mockClear(); });

describe('CanvasWorldSurface with no project', () => {
  it.each(['knowledge', 'room'] as const)('regression: the %s reading draws the empty lot with a working rail and the guidance on the site sign', async (reading) => {
    const { container } = render(<CanvasWorldSurface projectId={null} reading={reading} />);
    await waitFor(() => expect(container.querySelector<HTMLButtonElement>('[data-nav="flat"]')!.hasAttribute('aria-disabled')).toBe(false));
    expect(container.querySelector<HTMLButtonElement>('[data-nav="in"]')!.hasAttribute('aria-disabled')).toBe(false);
    expect(container.querySelector('.aw-empty-lot')).not.toBeNull();
    const sign = screen.getByTestId('agent-world-site-sign');
    expect(sign.textContent).toContain(TITLE);
    expect(sign.textContent).toContain(BODY);
    // Nothing covers the stage: no knowledge stage, no veil, and no source built for a project that is not there.
    expect(screen.queryByTestId('canvas-knowledge-surface')).toBeNull();
    expect(screen.queryByTestId('agent-world-veil')).toBeNull();
    expect(mocks.createSource).not.toHaveBeenCalled();
  });

  it('regression: the World opens uncovered, and an agent asked for by name opens the panel', () => {
    const plain = render(<CanvasWorldSurface projectId={null} />);
    expect(screen.getByTestId('agent-world-drawer').getAttribute('data-open')).toBe('false');
    plain.unmount();
    render(<CanvasWorldSurface projectId={null} reading="room" agentsRequest={{ agentId: 'ada', nonce: 1 }} />);
    expect(screen.getByTestId('agent-world-drawer').getAttribute('data-open')).toBe('true');
  });

  it('regression: a board with a project keeps its knowledge stage, with no lot and no guidance', () => {
    const { container } = render(<CanvasWorldSurface projectId={7} />);
    expect(screen.getByTestId('canvas-knowledge-surface').contains(screen.getByTestId('world-graph'))).toBe(true);
    expect(container.querySelector('.aw-empty-lot')).toBeNull();
    expect(screen.getByTestId('agent-world-site-sign').textContent).not.toContain(TITLE);
  });
});
