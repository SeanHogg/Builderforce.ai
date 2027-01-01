// @vitest-environment jsdom
/** regression: /create is the one World with every session's area, whatever the project, and a board's objects stand inside its session's area. */
import { act, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { boardRectToGround, type AgentWorldSurfaceProps } from '@builderforce/knowledge-graph-view';
import type { WorldSessionRow } from '@builderforce/creation-canvas-contract';
import { WorldSessionsProvider } from '@/lib/canvas/WorldSessionsContext';

const seen = vi.hoisted(() => ({ props: undefined as unknown, push: vi.fn(), world: vi.fn() }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(), usePathname: () => '/create', useRouter: () => ({ push: seen.push }),
}));
vi.mock('@/lib/AuthContext', () => {
  const auth = { isAuthenticated: true, user: { id: 'u' }, tenant: { id: 't' } };
  return { useAuth: () => auth, useOptionalAuth: () => auth };
});
vi.mock('@/lib/builderforceApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/builderforceApi')>();
  return { ...real, creationSessionsApi: { ...real.creationSessionsApi, world: seen.world } };
});
vi.mock('@/lib/knowledge/useAgentWorldCopy', () => ({ useAgentWorldCopy: () => ({}) }));
vi.mock('@builderforce/knowledge-graph-view', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-graph-view')>()),
  AgentWorldSurface: (props: AgentWorldSurfaceProps) => { seen.props = props; return <aside>{props.tabPanels?.sessions}</aside>; },
}));

import { BoardPlaceProvider, useBoardPlace, type BoardPlace } from './boardPlace';
import { WholeWorld } from './WholeWorld';

const row = (id: string, extent: WorldSessionRow['extent'] = null): WorldSessionRow => ({
  id, title: id, createdAt: '2027-01-01', worldArea: null, objectCount: 2, extent, needsYou: 0, running: false, canEdit: true,
});
beforeEach(() => { seen.props = undefined; seen.push.mockClear(); });

it('regression: with no project chosen the World still shows every session\'s area, none entered, and the list beside it', async () => {
  seen.world.mockResolvedValue({ sessions: [row('a'), row('b')], taken: [] });
  await act(async () => { render(<WholeWorld projectId={null} library={<p>library</p>} />); });
  const { sessions } = seen.props as AgentWorldSurfaceProps;
  expect(sessions?.entered).toBeNull();
  expect(sessions?.list.map(({ id, stand }) => [id, stand.on])).toEqual([['a', 'ground'], ['b', 'ground']]);
  expect(screen.getByText('library')).toBeTruthy();
  sessions?.enter('b');
  expect(seen.push).toHaveBeenCalledWith('/create/b');
});

it('regression: a board\'s objects stand inside its session\'s area, wherever they lie on the board', async () => {
  seen.world.mockResolvedValue({ sessions: [row('a'), row('far', { minX: 4000, minY: -2000, maxX: 4400, maxY: -1800 })], taken: [] });
  let place: BoardPlace | undefined;
  const Probe = () => { place = useBoardPlace(); return null; };
  const here = ['far'];
  await act(async () => { render(<WorldSessionsProvider here={here}><BoardPlaceProvider sessionId="far"><Probe /></BoardPlaceProvider></WorldSessionsProvider>); });
  const area = place?.area;
  if (!place || !area) throw new Error('the session has no area');
  for (const corner of [{ x: 4000, y: -2000 }, { x: 4400, y: -1800 }]) {
    const { x, z, width, depth } = boardRectToGround({ ...corner, width: 260, height: 180 }, place.origin);
    expect(x - width / 2).toBeGreaterThanOrEqual(area.x);
    expect(x + width / 2).toBeLessThanOrEqual(area.x + area.w);
    expect(z - depth / 2).toBeGreaterThanOrEqual(area.y);
    expect(z + depth / 2).toBeLessThanOrEqual(area.y + area.h);
  }
});
