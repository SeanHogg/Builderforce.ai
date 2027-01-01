// @vitest-environment jsdom
/** regression: the town chosen in the menu reaches the World being looked at, and no World that is only mounted. */
import { act, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AgentWorldSurfaceProps } from '@builderforce/knowledge-graph-view';
import { BoardOnScreenProvider } from '@/lib/canvas/BoardOnScreenContext';
import { visitTown } from '@/lib/canvas/worldTown';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());
vi.mock('@/lib/knowledge/useAgentWorldCopy', () => ({ useAgentWorldCopy: () => ({}) }));
vi.mock('@builderforce/knowledge-graph-view', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-graph-view')>()),
  AgentWorldSurface: ({ visit, onVisited }: AgentWorldSurfaceProps) => (
    <button type="button" onClick={() => { if (visit) onVisited?.(visit.nonce); }}>{visit ? `town ${visit.town}` : 'none'}</button>
  ),
}));

import { CanvasWorldSurface } from './CanvasWorldSurface';

beforeEach(() => act(() => visitTown('run', '/create/b1')));

it('regression: the World on screen is asked to fly, once', () => {
  render(<BoardOnScreenProvider onScreen><CanvasWorldSurface projectId={null} sessionId="b1" /></BoardOnScreenProvider>);
  expect(screen.getByRole('button')).toHaveTextContent('town run');
  act(() => screen.getByRole('button').click());
  expect(screen.getByRole('button')).toHaveTextContent('none');
});

it.each([
  ['kept behind another', false, false, 'b1'],
  ['under an open page', true, true, 'b1'],
  ['of no board', true, false, undefined],
])('regression: a World %s is not asked', (_where, onScreen, covered, sessionId) => {
  render(<BoardOnScreenProvider onScreen={onScreen} covered={covered}><CanvasWorldSurface projectId={null} {...(sessionId && { sessionId })} /></BoardOnScreenProvider>);
  expect(screen.getByRole('button')).toHaveTextContent('none');
});
