/** regression: the whole World shows the HQ and every town, on a desktop, beside an open panel and on a narrow phone. */
import { afterEach, expect, it, vi } from 'vitest';
import { WORLD_CAMERA } from '@builderforce/agent-world/placement';
import { bindRig, orbitBasis, type RigController } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { TOWN_IDS, TOWN_SITES, townSize } from '../terrain/townSites';
import { townRows, wholeGround, type WorldTown } from '../../../viewSpec/worldTowns';
import type { GroundRect } from '../../../viewSpec/worldEditing';
import type { StageBus } from '../../anchor/stageBus';
import { HQ_YARD } from './groundOnShow';
import { enteringOf, looksPastSession, overviewOf, type Overview } from './overview';
import { untouched } from './useWholeView';
import { focusGround, worldCameraOf } from './worldCamera';

const towns: readonly WorldTown[] = TOWN_IDS.map((id) => ({ id, name: id, hue: 'areaIdea', places: [] }));
const grounds: readonly GroundRect[] = [HQ_YARD, ...TOWN_IDS.map((id) => ({ x: TOWN_SITES[id].x, z: TOWN_SITES[id].z, ...townSize(TOWN_SITES[id]) }))];

/** Where a ground point falls on the stage: -1..1 from left to right and from bottom to top. */
function seen(view: Overview, stage: { width: number; height: number }, x: number, z: number): [number, number] {
    const eye = [0, 0, 0], up = [0, 0, 0], ahead = [0, 0, 0];
    orbitBasis({ tx: view.x, ty: 0, tz: view.z, yaw: view.yaw, pitch: view.pitch, distance: view.distance, fov: WORLD_CAMERA.fov, ...stage }, eye, up, ahead);
    const to = [x - eye[0]!, -eye[1]!, z - eye[2]!], along = (way: readonly number[]) => to.reduce((sum, value, i) => sum + value * way[i]!, 0);
    const half = Math.tan((WORLD_CAMERA.fov * Math.PI) / 360) * along(ahead);
    return [to[0]! / (half * (stage.width / stage.height)), along(up) / half];
}

it.each([
    ['a desktop', { width: 1600, height: 1000 }, 0],
    ['a desktop with the panel open', { width: 1600, height: 1000 }, 0.35],
    ['a narrow phone', { width: 360, height: 800 }, 0],
])('regression: on %s the HQ and every town are in view', (_name, stage, share) => {
    const view = overviewOf(wholeGround(townRows(towns))!, stage, share);
    for (const { x, z, width, depth } of grounds) {
        for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
            const [across, up] = seen(view, stage, x + (dx * width) / 2, z + (dz * depth) / 2);
            expect(across).toBeGreaterThanOrEqual(-1 + share * 2);
            expect(across).toBeLessThanOrEqual(1);
            expect(Math.abs(up)).toBeLessThanOrEqual(1);
        }
    }
});

it('regression: the World as it is designed opens on the design\'s own view', () => {
    const whole = wholeGround(townRows(towns))!, view = overviewOf(whole, { width: 1600, height: 1000 });
    expect(view.x).toBeCloseTo(2, 6);
    expect(view.z).toBeCloseTo(31, 6);
    expect(view.distance).toBeCloseTo(108, 6);
    expect(view.yaw).toBe(0);
    expect(view.pitch).toBeCloseTo(90 - (0.68 * 180) / Math.PI, 6);
});

it.each([
    ['a desktop', { width: 1920, height: 1060 }, 0],
    ['a desktop with Brain docked', { width: 1400, height: 1060 }, 0],
    ['a desktop with the panel open', { width: 1920, height: 1060 }, 0.21],
    ['a narrow phone', { width: 360, height: 800 }, 0],
])('regression: on %s what stands fills the free stage from side to side, the HQ high in it and the sea below', (_name, stage, share) => {
    const view = overviewOf(wholeGround(townRows(towns))!, stage, share), middle = share, half = 1 - share;
    const corners = grounds.flatMap(({ x, z, width, depth }) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([dx, dz]) => seen(view, stage, x + (dx! * width) / 2, z + (dz! * depth) / 2)));
    const across = corners.map(([at]) => (at - middle) / half), up = corners.map(([, at]) => at);
    // The towns reach almost to both edges of what is free.
    expect(Math.min(...across)).toBeLessThan(-0.7);
    expect(Math.max(...across)).toBeGreaterThan(0.7);
    expect(Math.min(...across)).toBeGreaterThanOrEqual(-0.95);
    expect(Math.max(...across)).toBeLessThanOrEqual(0.95);
    // The bottom is the sea's, and the HQ stands over the middle.
    expect(Math.min(...up)).toBeGreaterThanOrEqual(-0.65);
    expect(seen(view, stage, 0, 0)[1]).toBeGreaterThan(Math.max(0, (Math.max(...up) + Math.min(...up)) / 2));
});

it('regression: on a desktop the HQ stands in the upper third', () => {
    const stage = { width: 1920, height: 1060 };
    expect(seen(overviewOf(wholeGround(townRows(towns))!, stage), stage, 0, 0)[1]).toBeGreaterThan(1 / 3);
});

it('regression: ground that is used farther out takes the camera farther out', () => {
    const whole = wholeGround(townRows(towns))!, far = { x: -90, z: 20, width: 20, depth: 20 };
    const view = overviewOf({ ...whole, x: -22.85, width: 154.3, parts: [...whole.parts!, far] }, { width: 1600, height: 1000 });
    expect(view.distance).toBeGreaterThan(108);
    for (const dx of [-10, 10]) for (const dz of [-10, 10]) expect(Math.abs(seen(view, { width: 1600, height: 1000 }, far.x + dx, far.z + dz)[0])).toBeLessThanOrEqual(1);
});

it.each([
    ['a desktop', { width: 1600, height: 1000 }],
    ['a narrow phone', { width: 360, height: 800 }],
])('regression: on %s a view over the whole World is told from one of a session, by its width and its middle', (_name, stage) => {
    const area = { x: 81, z: 13, width: 31, depth: 27 }, across = ({ x, z, distance }: Overview) => ({ x, z, width: 2 * distance * Math.tan((WORLD_CAMERA.fov * Math.PI) / 360) * (stage.width / stage.height) });
    const entered = across(enteringOf(area, stage));
    expect(looksPastSession(across(overviewOf(wholeGround(townRows(towns))!, stage)), area, stage)).toBe(true);
    expect(looksPastSession(entered, area, stage)).toBe(false);
    // Farther out over the session is still of the session; far farther out is not, and a near look beside it is.
    expect(looksPastSession({ ...entered, width: entered.width * 1.8 }, area, stage)).toBe(false);
    expect(looksPastSession({ ...entered, width: entered.width * 2.2 }, area, stage)).toBe(true);
    expect(looksPastSession({ x: 0, z: 0, width: 20 }, area, stage)).toBe(false);
    expect(looksPastSession({ ...entered, width: 0 }, area, stage)).toBe(false);
});

it('regression: a session is entered as the design does it, and beside an open panel', () => {
    const stage = { width: 1000, height: 1000 }, over = (width: number, depth: number, share?: number) => enteringOf({ x: 5, z: 40, width, depth }, stage, share);
    expect(over(10, 8)).toMatchObject({ x: 5, z: 40, yaw: 0, distance: 29 });
    expect(over(14, 20).distance).toBeCloseTo(43, 6);
    expect(over(30, 10).distance).toBeCloseTo(55.5, 6);
    const beside = over(30, 10, 0.5);
    expect(beside.distance).toBeCloseTo(111, 6);
    // The area stands in the middle of what the panel leaves free.
    expect(seen(beside, stage, 5, 40)[0]).toBeCloseTo(0.5, 2);
});

it('regression: the HQ alone has no whole to show; the rig\'s resting view is used', () => {
    expect(wholeGround([])).toBeNull();
});

it('regression: a list that arrives late frames again only where nobody moved the camera', () => {
    const from = { x: 0, z: 0, width: 60 }, to = { x: 0, z: 30, width: 150 };
    expect(untouched({ x: 0, z: 15, width: 105 }, from, to)).toBe(true);
    expect(untouched(to, from, to)).toBe(true);
    expect(untouched({ x: 25, z: 15, width: 105 }, from, to)).toBe(false);
    expect(untouched({ x: 0, z: 30, width: 40 }, from, to)).toBe(false);
});

const unbind: (() => void)[] = [];
afterEach(() => { for (const off of unbind.splice(0)) off(); });

it('regression: the World\'s camera enters a session beside the panel that is open now', () => {
    const flyOver = vi.fn(), bus = { invalidate: vi.fn() } as unknown as StageBus;
    unbind.push(bindRig(bus, { width: 1000, height: 1000, orbiting: true, motionMs: 0, flyOver } as unknown as RigController));
    let share = 0;
    const camera = worldCameraOf(bus, () => share), area = { x: 5, z: 40, width: 30, depth: 10 };
    camera.enter!(area);
    share = 0.5;
    camera.enter!(area);
    const [alone, beside] = flyOver.mock.calls.map(([[x, , z], distance]) => ({ x: x / U, z: z / U, distance: (distance as number) / U }));
    expect(alone!.x).toBeCloseTo(5, 6);
    expect(alone!.z).toBeCloseTo(40, 6);
    expect(alone!.distance).toBeCloseTo(55.5, 6);
    expect(beside!.x).toBeLessThan(5);
    expect(beside!.distance).toBeCloseTo(111, 6);
});

it('regression: a town is flown to beside the open panel, at a distance the free part has room for', () => {
    const flyTo = vi.fn(), bus = { invalidate: vi.fn() } as unknown as StageBus;
    unbind.push(bindRig(bus, { width: 1600, height: 1000, yaw: 0, motionMs: 0, flyTo } as unknown as RigController));
    const town = { x: 44, z: 31, width: 40, depth: 10 };
    focusGround(bus, town);
    focusGround(bus, town, 0.4);
    const [alone, beside] = flyTo.mock.calls.map(([x, , zoom]) => ({ x: x / U, zoom: zoom as number }));
    expect(alone!.x).toBeCloseTo(44, 6);
    expect(beside!.x).toBeLessThan(44);
    expect(beside!.zoom).toBeCloseTo(alone!.zoom * 0.6, 6);
});
