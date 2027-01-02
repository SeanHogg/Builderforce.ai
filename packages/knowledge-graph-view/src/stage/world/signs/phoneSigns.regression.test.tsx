// @vitest-environment jsdom
/**
 * On a phone the whole World is small: the HQ's names were dropped one below the other out over the sea, while the towns,
 * which stand near the stage's edges, had no name at all. The towns are named first and whole; a name without room hides.
 */
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { StageBus } from '../../anchor/stageBus';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { PlaceAnchor } from '../placeAnchors';
import { DRAWER_STRIP_PX, pinOnStage, RAIL_PX, type PlacedSign } from './keepOnStage';
import { SignsOverlay } from './WorldSigns';

const SIZE = { width: 100, height: 30 };

describe('pinOnStage on a phone', () => {
    const STAGE = { width: 360, height: 600 };
    it('regression: a sign that may slide is whole at either edge while its object is on the stage', () => {
        const options = { left: DRAWER_STRIP_PX, slide: true };
        expect(pinOnStage({ x: 30, y: 300, ok: true }, SIZE, STAGE, [], options)).toEqual({ x: DRAWER_STRIP_PX + 50, y: 300 });
        expect(pinOnStage({ x: 340, y: 300, ok: true }, SIZE, STAGE, [], options)).toEqual({ x: 360 - RAIL_PX - 50, y: 300 });
    });

    it('a name that may not move still steps below the stage\'s own controls, and hides only for another name', () => {
        const controls: PlacedSign[] = [{ x: 150, y: 300, h: 40, half: 60 }], placed = [...controls];
        expect(pinOnStage({ x: 150, y: 290, ok: true }, SIZE, STAGE, placed, { still: true, controls })).toEqual({ x: 150, y: 338 });
        expect(pinOnStage({ x: 150, y: 290, ok: true }, SIZE, STAGE, placed, { still: true, controls })).toBeNull();
    });

    it('still hides it when its object is off the stage, taking no room', () => {
        const placed: PlacedSign[] = [];
        expect(pinOnStage({ x: -5, y: 300, ok: true }, SIZE, STAGE, placed, { slide: true })).toBeNull();
        expect(pinOnStage({ x: 365, y: 300, ok: true }, SIZE, STAGE, placed, { slide: true })).toBeNull();
        expect(placed).toHaveLength(0);
    });
});

describe('the places\' names on a narrow stage', () => {
    beforeEach(() => {
        vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(SIZE.width);
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(SIZE.height);
    });
    afterEach(() => vi.restoreAllMocks());

    const anchor = (id: string, group: PlaceAnchor['group'], x: number): PlaceAnchor => {
        const row: AgentWorldRow = { id, title: id };
        return { id, group, kind: null, rows: [row], position: [x, 0, 0], label: [x, 0, 0] };
    };
    // The kiosks stand before the town in the World's order, all three on one spot.
    const anchors = [anchor('chat', 'kiosk', 150), anchor('ideas', 'kiosk', 150), anchor('make', 'town', 150)];
    const shown = (width: number) => {
        const projector: Projector = { width, height: 600, pxPerWorld: 1, key: `k${width}`, project(x, _y, _z, out) { out[0] = x; out[1] = 300; return true; } };
        const bus = new StageBus();
        bus.frame(projector);
        const { container } = render(<SignsOverlay bus={bus} places={[]} anchors={anchors} copy={copy} agents={[]} />);
        bus.frame(projector);
        return [...container.querySelectorAll<HTMLElement>('[data-place]')].filter(el => !el.hidden).map(el => el.dataset.place);
    };

    it('regression: names the town, and hides the names without room instead of dropping them elsewhere', () => {
        expect(shown(360)).toEqual(['make']);
    });

    it('a wide stage still shows them all, each below the other', () => {
        expect(shown(1200)).toEqual(['chat', 'ideas', 'make']);
    });
});
