// @vitest-environment jsdom
/**
 * Issue 1 (the Canvas World vs its mockup): a place's plate whose object was off the stage was clamped onto the stage's edge
 * (`keepOnStage`), so "Launch", "Presentation", "Knowledge" and "Operate" floated at the border with nothing drawn under them.
 * The mockup's place captions stand on their object's point and show only while whole inside the free stage (M:3554,
 * M:2984-2999): a plate is pinned there or hidden, never edge-clamped.
 */
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { StageBus } from '../../anchor/stageBus';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { DRAWER_STRIP_PX, pinOnStage, type PlacedSign } from './keepOnStage';
import { SignsOverlay } from './WorldSigns';

const STAGE = { width: 800, height: 600 };
const SIZE = { width: 100, height: 30 };

describe('pinOnStage', () => {
    it('pins a plate on its object\'s point while it is whole inside the free stage', () => {
        expect(pinOnStage({ x: 400, y: 300, ok: true }, SIZE, STAGE, [])).toEqual({ x: 400, y: 300 });
    });

    it('regression: a plate whose object is past an edge hides instead of sliding onto the edge', () => {
        expect(pinOnStage({ x: -200, y: 300, ok: true }, SIZE, STAGE, [], { left: DRAWER_STRIP_PX })).toBeNull();
        expect(pinOnStage({ x: 20, y: 300, ok: true }, SIZE, STAGE, [], { left: DRAWER_STRIP_PX })).toBeNull();
        expect(pinOnStage({ x: 790, y: 300, ok: true }, SIZE, STAGE, [])).toBeNull();
        expect(pinOnStage({ x: 400, y: 20, ok: true }, SIZE, STAGE, [])).toBeNull();
        expect(pinOnStage({ x: 400, y: 700, ok: true }, SIZE, STAGE, [])).toBeNull();
        expect(pinOnStage({ x: 400, y: 300, ok: false }, SIZE, STAGE, [])).toBeNull();
    });

    it('drops a plate below one already placed on its spot, and hides it when that takes it off the stage', () => {
        const placed: PlacedSign[] = [];
        expect(pinOnStage({ x: 400, y: 300, ok: true }, SIZE, STAGE, placed)).toEqual({ x: 400, y: 300 });
        expect(pinOnStage({ x: 410, y: 300, ok: true }, SIZE, STAGE, placed)).toEqual({ x: 410, y: 338 });
        const low: PlacedSign[] = [];
        pinOnStage({ x: 400, y: 590, ok: true }, SIZE, STAGE, low);
        expect(pinOnStage({ x: 400, y: 590, ok: true }, SIZE, STAGE, low)).toBeNull();
    });

    it('regression: a plate that may not move hides where another stands, and takes no room', () => {
        const placed: PlacedSign[] = [];
        expect(pinOnStage({ x: 400, y: 300, ok: true }, SIZE, STAGE, placed, { still: true })).toEqual({ x: 400, y: 300 });
        expect(pinOnStage({ x: 410, y: 300, ok: true }, SIZE, STAGE, placed, { still: true })).toBeNull();
        expect(placed).toHaveLength(1);
    });
});

describe('the place plates on the stage', () => {
    it('regression: the plate of a place whose object is off the stage is hidden; one on the stage shows on its object', () => {
        // The launch pad (z −30) projects past the left edge; the App kiosk mid-stage.
        const projector: Projector = {
            width: 800, height: 600, pxPerWorld: 1, key: 'k',
            project(_x, _y, z, out) { out[0] = z < -500 ? -300 : 400; out[1] = 300; return true; },
        };
        const bus = new StageBus();
        bus.frame(projector);
        const places: AgentWorldRow[] = [
            { id: 'canvas:launch', title: 'Launch', landmark: 'launch' },
            { id: 'tour', title: 'Presentation', landmark: 'launch' },
            { id: 'canvas:app', title: 'App', landmark: 'app' },
        ];
        render(<SignsOverlay bus={bus} places={places} copy={copy} agents={[]} />);
        bus.frame(projector);
        const launch = document.querySelector<HTMLElement>('[data-place="landmark:launch"]')!;
        const app = document.querySelector<HTMLElement>('[data-place="kiosk:canvas:app"]')!;
        expect(launch.hidden).toBe(true);
        expect(app.hidden).toBe(false);
        expect(app.style.left).toBe('400px');
    });
});
