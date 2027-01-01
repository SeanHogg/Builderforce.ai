// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import type { AgentWorldRow } from './agentWorldTypes';
import { useWorldTowns } from './useWorldTowns';
import { WorldCrumbs } from './WorldCrumbs';
import { townGround, townRows, type WorldTown } from './worldTowns';

const open = vi.fn();
const towns: readonly WorldTown[] = [
    { id: 'make', name: 'Make', hue: 'areaMake', needs: 2, places: [{ id: 'team', name: 'Team', icon: 'person', open }, { id: 'quality', name: 'Quality', icon: 'check', needs: 2, open }] },
    { id: 'idea', name: 'Idea', hue: 'areaIdea', places: [{ id: 'sessions', name: 'Sessions', icon: 'board', open }] },
];
const host: readonly AgentWorldRow[] = [{ id: 'app', title: 'App', landmark: 'app' }];
const view = (given?: readonly WorldTown[]) => renderHook(() => useWorldTowns(given, host, 'World'));
afterEach(() => { cleanup(); open.mockClear(); });

describe('the towns of the World', () => {
    it('regression: they come only from the `towns` capability', () => {
        expect(view().result.current.places).toBe(host);
        const rows = view(towns).result.current.places.slice(host.length);
        expect(rows.map(({ title }) => title)).toEqual(['Idea', 'Sessions', 'Make', 'Team', 'Quality']);
    });

    it('regression: the breadcrumb is World › Town › Place, and climbs', () => {
        const { result } = view(towns);
        expect(result.current.trail).toEqual([]);
        act(() => result.current.arrived('make'));
        expect(result.current.trail.map(({ name }) => name)).toEqual(['World', 'Make']);
        act(() => result.current.arrived('quality'));
        render(<WorldCrumbs copy={copy} crumbs={result.current.trail} onCrumb={result.current.climb} named />);
        expect(screen.getByTestId('agent-world-crumbs').textContent).toBe('World›Make›Quality');
        act(() => screen.getByRole('button', { name: 'Make' }).click());
        expect(result.current.asked?.town).toBe('make');
        act(() => screen.getByRole('button', { name: 'World' }).click());
        expect(result.current.asked?.town).toBeNull();
    });

    it('regression: a town is flown to and opens nothing; a building is flown to and opened', () => {
        const { result } = view(towns);
        act(() => { expect(result.current.go('town:make')).toBe(true); });
        expect(result.current.asked?.town).toBe('make');
        expect(open).not.toHaveBeenCalled();
        act(() => { expect(result.current.go('town-place:team')).toBe(true); });
        expect(result.current.asked?.town).toBe('team');
        expect(open).toHaveBeenCalledTimes(1);
        act(() => { expect(result.current.go('app')).toBe(false); });
    });

    it('a place has its own ground, closer than its town\'s', () => {
        const rows = townRows(towns), town = townGround('make', rows)!, place = townGround('quality', rows)!;
        expect(place.width).toBeLessThan(town.width);
        expect(townGround('nowhere', rows)).toBeNull();
    });
});
