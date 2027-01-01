// @vitest-environment jsdom
/** regression: the World is told when the shell's destination panel covers its board (its introduction waits), and only then. */
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { AgentWorldSurfaceProps } from '@builderforce/knowledge-graph-view';
import { BoardOnScreenProvider } from '@/lib/canvas/BoardOnScreenContext';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());
vi.mock('@/lib/knowledge/useAgentWorldCopy', () => ({ useAgentWorldCopy: () => ({}) }));
vi.mock('@builderforce/knowledge-graph-view', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-graph-view')>()),
  AgentWorldSurface: ({ covered }: AgentWorldSurfaceProps) => <output data-testid="covered">{String(covered)}</output>,
}));

import { CanvasWorldSurface } from './CanvasWorldSurface';

it.each([true, false])('regression: a board covered=%s hands the same to the World', (covered) => {
  render(<BoardOnScreenProvider onScreen covered={covered}><CanvasWorldSurface projectId={null} /></BoardOnScreenProvider>);
  expect(screen.getByTestId('covered')).toHaveTextContent(String(covered));
});

it('regression: a World outside the stage (a page of its own) is uncovered', () => {
  render(<CanvasWorldSurface projectId={null} />);
  expect(screen.getByTestId('covered')).toHaveTextContent('false');
});
