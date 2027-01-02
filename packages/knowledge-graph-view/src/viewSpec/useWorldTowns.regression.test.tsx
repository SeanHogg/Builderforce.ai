// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentWorldRow } from './agentWorldTypes';
import { useWorldTowns } from './useWorldTowns';
import type { WorldSpot } from './useWorldVisit';
import { townGround, townRows, type WorldTown } from './worldTowns';

const open = vi.fn(), onVisit = vi.fn();
const towns: readonly WorldTown[] = [
    { id: 'make', name: 'Make', hue: 'areaMake', needs: 2, places: [{ id: 'team', name: 'Team', icon: 'person', open }, { id: 'quality', name: 'Quality', icon: 'check', needs: 2, open }] },
    { id: 'idea', name: 'Idea', hue: 'areaIdea', places: [{ id: 'sessions', name: 'Sessions', icon: 'board', open }] },
];
const host: readonly AgentWorldRow[] = [{ id: 'app', title: 'App', landmark: 'app' }];
const view = (given?: readonly WorldTown[], at: WorldSpot | null = null) => renderHook(({ spot }: { spot: WorldSpot | null }) =>
    useWorldTowns({ towns: given, places: host, worldName: 'World', spot, onVisit }), { initialProps: { spot: at } });
afterEach(() => { open.mockClear(); onVisit.mockClear(); });

describe('the towns of the World', () => {
    it('regression: they come only from the `towns` capability', () => {
        expect(view().result.current.places).toBe(host);
        const rows = view(towns).result.current.places.slice(host.length);
        expect(rows.map(({ title }) => title)).toEqual(['Idea', 'Sessions', 'Make', 'Team', 'Quality']);
    });

    it('regression: the breadcrumb is World › Town › Place of the host\'s record, and climbs by asking the host', () => {
        const { result, rerender } = view(towns);
        const names = () => result.current.trail.map(({ name }) => name);
        expect(names()).toEqual([]);
        rerender({ spot: { town: 'make' } });
        expect(names()).toEqual(['World', 'Make']);
        rerender({ spot: { town: 'quality', within: 'make' } });
        expect(names()).toEqual(['World', 'Make', 'Quality']);
        act(() => result.current.climb(1));
        act(() => result.current.climb(0));
        expect(onVisit.mock.calls).toEqual([['make'], [null]]);
        rerender({ spot: null });
        expect(names()).toEqual([]);
    });

    it('regression: a place this account lacks is its town', () => {
        const { result } = view(towns, { town: 'integrations', within: 'make' });
        expect(result.current.trail.map(({ name }) => name)).toEqual(['World', 'Make']);
        expect(result.current.townOf({ town: 'integrations', within: 'make' })).toBe('make');
        expect(result.current.townOf({ town: 'nowhere' })).toBeNull();
    });

    it('regression: a town is asked for and opens nothing; a building is asked for and opened', () => {
        const { result } = view(towns);
        act(() => { expect(result.current.go('town:make')).toBe(true); });
        expect(onVisit).toHaveBeenLastCalledWith('make');
        expect(open).not.toHaveBeenCalled();
        act(() => { expect(result.current.go('town-place:team')).toBe(true); });
        expect(onVisit).toHaveBeenLastCalledWith('team');
        expect(open).toHaveBeenCalledTimes(1);
        act(() => { expect(result.current.go('app')).toBe(false); });
        expect(onVisit).toHaveBeenCalledTimes(2);
    });

    describe('with a place open in the panel', () => {
        const raise = vi.fn(), close = vi.fn();
        afterEach(() => { raise.mockClear(); close.mockClear(); });
        const at = (place: string | undefined) => renderHook(() => useWorldTowns({ towns, places: host, worldName: 'World', spot: null, onVisit, opened: { place, raise, close } })).result;

        it('regression: that is where the person is, and climbing the trail closes it', () => {
            const result = at('quality');
            expect(result.current.trail.map(({ name }) => name)).toEqual(['World', 'Make', 'Quality']);
            act(() => result.current.climb(1));
            act(() => result.current.climb(0));
            expect(close).toHaveBeenCalledTimes(2);
            expect(onVisit.mock.calls).toEqual([['make'], [null]]);
            expect(at(undefined).current.trail).toEqual([]);
        });

        it('regression: pressing its building brings it forward and never opens it again; another building opens its own', () => {
            const result = at('quality');
            act(() => { result.current.go('town-place:quality'); });
            expect([raise.mock.calls.length, open.mock.calls.length, close.mock.calls.length]).toEqual([1, 0, 0]);
            act(() => { result.current.go('town-place:team'); });
            expect([raise.mock.calls.length, open.mock.calls.length, close.mock.calls.length]).toEqual([1, 1, 0]);
        });

        it('regression: going to a town closes it', () => {
            const result = at('quality');
            act(() => { result.current.go('town:make'); });
            expect(close).toHaveBeenCalledTimes(1);
            expect(onVisit).toHaveBeenCalledExactlyOnceWith('make');
        });
    });

    it('regression: the city is flown to from its town and opens nothing', () => {
        const city = vi.fn();
        const { result } = view([{ id: 'make', name: 'Make', hue: 'areaMake', places: [{ id: 'city', name: 'City & HQ', icon: 'workspace', ground: 'city', open: city }] }]);
        act(() => { expect(result.current.go('town-place:city')).toBe(true); });
        expect(onVisit).toHaveBeenCalledExactlyOnceWith('city');
        expect(city).not.toHaveBeenCalled();
    });

    it('a place has its own ground, closer than its town\'s', () => {
        const rows = townRows(towns), town = townGround('make', rows)!, place = townGround('quality', rows)!;
        expect(place.width).toBeLessThan(town.width);
        expect(townGround('nowhere', rows)).toBeNull();
    });
});
