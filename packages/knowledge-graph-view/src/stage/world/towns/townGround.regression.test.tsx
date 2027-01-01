// @vitest-environment jsdom
/** regression: a town's ground is pressed to fly there, an object on it wins, and an agent can stand at a town or a building. */
import { cleanup, fireEvent, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { townRows, type WorldTown } from '../../../viewSpec/worldTowns';
import { WorldModeContext, type WorldMode } from '../../../viewSpec/worldMode';
import { placeSlots, placeSpots } from '../../agents/placeSlots';
import type { StageBus } from '../../anchor/stageBus';
import type { Target } from '../../interaction/affordances';
import { publishStagePick } from '../../interaction/stagePick';
import { placeAnchors } from '../placeAnchors';
import { useGroundClicks } from '../sessions/useGroundClicks';
import { TOWN_SITES } from '../terrain/townSites';
import { townAt, townStands } from './townStands';

const stage = vi.hoisted(() => ({ canvas: null as unknown }));
vi.mock('@react-three/fiber', async (original) => ({ ...(await original<Record<string, unknown>>()), useThree: () => ({ gl: { domElement: stage.canvas } }) }));

const towns: readonly WorldTown[] = [{ id: 'make', name: 'Make', hue: 'areaMake', places: [{ id: 'team', name: 'Team', icon: 'person', open: vi.fn() }] }];
const rows = townRows(towns), stands = townStands(rows);

afterEach(cleanup);

/** One px on the screen is one design unit of the ground. */
function press({ mode = 'look', object = null }: { mode?: WorldMode; object?: Target | null } = {}) {
    const box = document.createElement('div'), canvas = document.createElement('canvas');
    box.append(canvas);
    document.body.append(box);
    stage.canvas = canvas;
    const bus = { pick: () => null } as unknown as StageBus, enter = vi.fn();
    publishStagePick(bus, { objectAt: () => object, groundAt: (x, y) => [x * U, y * U] });
    renderHook(() => useGroundClicks(bus, (point) => townAt(stands, point), enter), {
        wrapper: ({ children }: { children: ReactNode }) => <WorldModeContext.Provider value={{ mode, setMode: vi.fn() }}>{children}</WorldModeContext.Provider>,
    });
    return { enter, at: (x: number, z: number) => {
        fireEvent.pointerDown(canvas, { clientX: x, clientY: z });
        fireEvent.click(canvas, { clientX: x, clientY: z });
    } };
}
const { x, z } = TOWN_SITES.make;

it('regression: pressing a town\'s ground asks for that town; open land asks for nothing', () => {
    const { enter, at } = press();
    at(x + 1, z + 1);
    at(0, 0);
    expect(enter.mock.calls).toEqual([['town:make']]);
});

it.each([
    ['a sign or a building on it takes the press', { object: {} as Target }],
    ['the person walks', { mode: 'walk' as const }],
])('regression: nothing is asked while %s', (_why, given) => {
    const { enter, at } = press(given);
    at(x + 1, z + 1);
    expect(enter).not.toHaveBeenCalled();
});

it('regression: an agent at work on a town or a building stands at a real point', () => {
    const slots = placeSlots(placeSpots(placeAnchors(rows, U), rows, U), new Set(['town:make', 'town-place:team']), U);
    expect(slots.map(({ id }) => id).sort()).toEqual(['town-place:team', 'town:make']);
    for (const slot of slots) expect([slot.x, slot.z].every(Number.isFinite)).toBe(true);
});
