// @vitest-environment jsdom
/** regression: an area of the World is a town that is flown to; no list page is opened. */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NAV_GROUPS } from '@/lib/navGroups';
import { appBuildingId, MOST_APP_BUILDINGS } from '@/lib/canvas/appBuilding';
import { groundRows, IDEA_ROWS, railRows, resolvePlaces } from '@/lib/navPlaces';

const state = vi.hoisted(() => ({ pathname: '/create/b1', push: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: state.push }),
}));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => NAV_GROUPS }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

const { useWorldAreas, WorldAreasProvider } = await import('@/components/creation-canvas/worldBoard/worldAreas');
const { useTownVisit, visitTown } = await import('@/lib/canvas/worldTown');
const { useFlyToArea } = await import('./flyToArea');
const { townsOf } = await import('@/components/creation-canvas/worldBoard/useWorldTowns');

const flight = () => renderHook(() => useTownVisit(true)).result.current?.town;

beforeEach(() => {
  localStorage.clear();
  state.pathname = '/create/b1';
  state.push.mockClear();
  act(() => visitTown(null, ''));
});

describe('flying to an area', () => {
  it('regression: choosing an area on the World flies there and does not navigate away', () => {
    const { result } = renderHook(useWorldAreas, { wrapper: WorldAreasProvider });
    act(() => result.current.onStage!('make'));
    expect(flight()).toBe('make');
    expect(state.push).not.toHaveBeenCalled();
  });

  it('regression: from a page it opens the World, which then flies', () => {
    state.pathname = '/insights';
    const { result } = renderHook(useFlyToArea);
    act(() => result.current('quality'));
    expect(flight()).toBe('quality');
    expect(state.push.mock.calls).toEqual([['/create']]);
  });
});

describe('the towns on the ground', () => {
  const places = resolvePlaces(NAV_GROUPS, true);
  const go = vi.fn(), create = vi.fn();
  beforeEach(() => { go.mockClear(); create.mockClear(); });
  const towns = townsOf({ places, needs: new Map([['quality', 3]]), nameOf: (key) => key, reachable: () => true, go, create });

  it('regression: Idea Town is built of the menu\'s own Idea rows, Create first', () => {
    const idea = towns.find(({ id }) => id === 'idea')!.places;
    expect(idea.map(({ id, name, icon }) => [id, name, icon])).toEqual(IDEA_ROWS.map(({ id, labelKey, icon }) => [id, labelKey, icon]));
    expect(idea[0]!.name).toBe('group.create');
    idea[0]!.open();
    expect([create.mock.calls.length, go.mock.calls.length]).toEqual([1, 0]);
  });

  it('hold the places the menu lists, with what waits there', () => {
    for (const stage of ['make', 'run', 'measure', 'reach'] as const) {
      expect(towns.find(({ id }) => id === stage)!.places.map(({ id }) => id)).toEqual([...groundRows(stage), ...railRows(places, stage)].map(({ id }) => id));
    }
    const make = towns.find(({ id }) => id === 'make')!;
    expect([make.needs, make.places.find(({ id }) => id === 'quality')!.needs]).toEqual([3, 3]);
    expect(towns.at(-1)!.places.length).toBeGreaterThan(0);
    make.places.find(({ id }) => id === 'quality')!.open();
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('regression: the city stands in Make Town as ground of the World and opens nothing', () => {
    const city = towns.find(({ id }) => id === 'make')!.places[0]!;
    expect(city).toMatchObject({ id: 'city', ground: 'city', name: 'place.city' });
    city.open();
    expect(go).not.toHaveBeenCalled();
  });

  it('regression: the installed apps stand in Reach Town after its own places, so many at most, and each opens its page', () => {
    const apps = Array.from({ length: MOST_APP_BUILDINGS + 3 }, (_, at) => ({ id: `a${at}`, name: `App ${at}`, icon: 'insights', homePath: `/apps/a${at}` }));
    const reach = townsOf({ places, needs: new Map(), nameOf: (key) => key, reachable: () => true, go, create, apps }).find(({ id }) => id === 'reach')!.places;
    const own = railRows(places, 'reach').map(({ id }) => id);
    expect(reach.map(({ id }) => id)).toEqual([...own, ...apps.slice(0, MOST_APP_BUILDINGS).map(({ id }) => appBuildingId(id))]);
    reach[own.length]!.open();
    expect(go.mock.calls).toEqual([['/apps/a0']]);
  });

  it('a town with no place for this account does not stand', () => {
    expect(townsOf({ places: [], needs: new Map(), nameOf: (key) => key, reachable: () => true, go, create })).toEqual([]);
  });
});
