import { describe, expect, it, vi } from 'vitest';
import { worldFrameBeside } from '@builderforce/agent-world/placement';
import { bindRig } from '@builderforce/stage3d/kit';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { FRAME_BESIDE_DISTANCE, frameBeside, panelShareOf } from './frameBeside';
import { frameOpened } from './InteractionLayer';
import { target } from './targetFixture';
import type { StageBus } from '../anchor/stageBus';

const rigAt = (yaw: number) => ({ yaw, motionMs: 0, dollyTo: vi.fn() });

describe('an opened object is framed beside the panel', () => {
    it('regression: the panel share is its width over the stage, and 0 at phone width (the panel covers the world)', () => {
        expect(panelShareOf(600, 1500)).toBeCloseTo(0.4, 12);
        expect(panelShareOf(340, 360)).toBe(0);
        expect(panelShareOf(400, 0)).toBe(0);
    });

    it('regression: the rig flies to worldFrameBeside\'s target at the mockup distance (30 world units), turned by its heading', () => {
        const rig = rigAt(30);
        frameBeside(rig, 10, -4, 0.4, 16 / 9);
        const { target: aim, distance } = worldFrameBeside(10, -4, FRAME_BESIDE_DISTANCE * U, Math.PI / 6, 0.4, 16 / 9);
        expect(rig.dollyTo).toHaveBeenCalledWith(distance, expect.any(Number), 0, aim);
        // No panel share: the object is centred.
        const centred = rigAt(0);
        frameBeside(centred, 10, -4, 0, 1);
        expect(centred.dollyTo.mock.calls[0]![3]).toEqual([10, 0, -4]);
    });

    it('regression: the stage frames the target the open place names, on its rig; nothing when the object is not on show', () => {
        const rig = rigAt(0);
        const bus = { projector: { width: 1600, height: 900 } } as unknown as StageBus;
        const unbind = bindRig(bus, rig as never);
        const shop = target('site', { key: 'object:shop', ref: 'object:shop', source: 'place', min: [8, 0, 2], max: [12, 3, 6] });
        expect(frameOpened(bus, [shop], 'object:missing', 0.4)).toBe(false);
        expect(rig.dollyTo).not.toHaveBeenCalled();
        expect(frameOpened(bus, [shop], 'object:shop', 0.4)).toBe(true);
        const { target: aim } = worldFrameBeside(10, 4, FRAME_BESIDE_DISTANCE * U, 0, 0.4, 1600 / 900);
        expect(rig.dollyTo.mock.calls[0]![3]).toEqual(aim);
        unbind();
        expect(frameOpened(bus, [shop], 'object:shop', 0.4)).toBe(false);
    });
});
