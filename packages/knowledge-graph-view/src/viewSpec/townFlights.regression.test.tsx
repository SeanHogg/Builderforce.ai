// @vitest-environment jsdom
/** regression: what a visit does where the place is missing, over the whole World and without 3D, and when a town is left. */
import { cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceSiteContext, type TownsListed } from '../stage/world/hq/siteContext';
import { TownsHere } from './TownList';
import { useTownLeft, type TownLeftPorts } from './useTownLeft';
import { useWorldVisit, type WorldVisit, type WorldVisitPorts } from './useWorldVisit';
import { useTownFlights } from './useTownFlights';
import { useWorldTowns } from './useWorldTowns';
import type { RigChrome } from './worldGraph';
import { townGround, townRows, type WorldTown } from './worldTowns';

const GROUND = { x: -47, z: 10, width: 18, depth: 18 };
const WHOLE = { x: 0, z: 20, width: 110, depth: 70 };
const rig = (rest?: RigChrome['rest']) => ({ nav: vi.fn(), focus: vi.fn(), survey: vi.fn(), heading: 0, depth: 1, ...(rest && { rest }) });
afterEach(cleanup);

describe('a visit', () => {
    const fly = (visit: WorldVisit, over: Partial<WorldVisitPorts>) => {
        const ports: WorldVisitPorts = { rig: rig(), away: false, comeOut: vi.fn(), groundOf: (town) => (town === 'make' ? GROUND : null), whole: WHOLE, onVisited: vi.fn(), ...over };
        renderHook(() => useWorldVisit(visit, ports));
        return ports;
    };

    it('regression: to a place that does not stand flies to its town, not to the HQ', () => {
        const { rig: flown } = fly({ town: 'quality', within: 'make', nonce: 1 }, {});
        expect(flown!.focus).toHaveBeenCalledExactlyOnceWith(GROUND);
        expect(flown!.nav).not.toHaveBeenCalled();
    });

    it('regression: to the whole World shows all its ground, the towns with the HQ', () => {
        const { rig: flown } = fly({ town: null, nonce: 1 }, {});
        expect(flown!.survey).toHaveBeenCalledExactlyOnceWith(WHOLE);
        expect(flown!.nav).not.toHaveBeenCalled();
    });

    it('regression: without 3D is answered by the list, and no flight stays owed', () => {
        const list = vi.fn(), visit = { town: 'make', nonce: 4 };
        const { onVisited } = fly(visit, { rig: null, away: true, list });
        expect(list).toHaveBeenCalledExactlyOnceWith(visit);
        expect(onVisited).toHaveBeenCalledWith(4);
    });
});

describe('the towns as a list', () => {
    const towns = (goTo: TownsListed['goTo'], shown = vi.fn()): TownsListed => ({
        heading: 'Towns', goTo, shown,
        list: [{ id: 'idea', name: 'Idea', hue: 'areaIdea', places: [] }, { id: 'make', name: 'Make', hue: 'areaMake', places: [{ id: 'team', name: 'Team', icon: 'person', open: vi.fn() }] }],
    });
    const show = (listed: TownsListed) => render(<WorkspaceSiteContext.Provider value={{ places: [], openPlace: vi.fn(), pickPlace: vi.fn(), towns: listed }}><TownsHere /></WorkspaceSiteContext.Provider>);

    it('regression: goes to the town asked for, once', () => {
        const listed = towns('make');
        show(listed);
        expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Make' }));
        expect(listed.shown).toHaveBeenCalledTimes(1);
    });

    it('takes the keyboard nowhere by itself', () => {
        show(towns(null));
        expect(document.activeElement).toBe(document.body);
    });
});

describe('leaving a town', () => {
    const AT = { x: -45, z: 12, width: 30 }, AWAY = { x: 40, z: 30, width: 30 }, OUT = { x: -47, z: 10, width: 160 };
    const mount = (given: Partial<TownLeftPorts>) => {
        const onLeft = vi.fn(), ports: TownLeftPorts = { there: true, ground: GROUND, entered: null, onLeft, ...given };
        const { rerender } = renderHook(({ r, p }: { r: RigChrome | null; p: TownLeftPorts }) => useTownLeft(r, p), { initialProps: { r: null as RigChrome | null, p: ports } });
        return { onLeft, go: (r: RigChrome | null, p: Partial<TownLeftPorts> = {}) => rerender({ r, p: { ...ports, ...p } }) };
    };

    it.each([['elsewhere', AWAY], ['far out', OUT]])('regression: the camera resting %s leaves it', (_where, rest) => {
        const { onLeft, go } = mount({});
        go(rig(AT));
        go(rig());
        expect(onLeft).not.toHaveBeenCalled();
        go(rig(rest));
        expect(onLeft).toHaveBeenCalledTimes(1);
    });

    it('regression: a flight still owed is no leaving, nor is the moment it starts', () => {
        const { onLeft, go } = mount({ there: false });
        const before = rig(AWAY);
        go(before, { there: false });
        go(before, { there: true });
        expect(onLeft).not.toHaveBeenCalled();
    });

    it('regression: the city is listed in a town and left by leaving its own ground, not that town\'s', () => {
        const towns: readonly WorldTown[] = [{ id: 'make', name: 'Make', hue: 'areaMake', places: [{ id: 'city', name: 'City', icon: 'workspace', ground: 'city', open: vi.fn() }] }];
        const places = townRows(towns), city = townGround('city', places)!, make = townGround('make', places)!;
        const onLeftTown = vi.fn(), spot = { town: 'city', within: 'make' };
        const { rerender } = renderHook(({ at }: { at: RigChrome }) => useTownFlights({
            town: useWorldTowns({ towns, places: [], worldName: 'World', spot, onVisit: vi.fn() }), towns, places, room: undefined, sessions: undefined, rig: at,
            away: false, comeOut: vi.fn(), noWebgl: false, heading: 'Towns', visit: undefined, onVisited: undefined, spot, onLeftTown,
        }), { initialProps: { at: rig({ x: city.x, z: city.z, width: city.width }) } });
        expect(onLeftTown).not.toHaveBeenCalled();
        rerender({ at: rig({ x: city.x + city.width * 2, z: make.z, width: make.width }) });
        expect(onLeftTown).toHaveBeenCalledTimes(1);
    });

    it('regression: entering a session leaves it', () => {
        const { onLeft, go } = mount({});
        go(null, { entered: 'b1' });
        expect(onLeft).toHaveBeenCalledTimes(1);
    });
});
