import { describe, expect, it } from 'vitest';
import { departedFigures, figureWalkers, releaseFigures, retireAbsent, shareFigures, stepsFigures } from './figureMotion';

const walker = (x: number, z: number) => ({ x, y: 0, z, yaw: 0, phase: 0, moving: false });

describe('one stage of a World shell steps its shared walkers', () => {
    it('regression: an empty lot mounted beside the city does not step the city\'s walkers', () => {
        const shell = {}, city = {}, lot = {};
        shareFigures(city, shell);
        // The lot mounts while the city's site is still idle: it binds to the same shell but yields.
        shareFigures(lot, shell, { yields: true });
        expect(stepsFigures(city)).toBe(true);
        expect(stepsFigures(lot)).toBe(false);
        figureWalkers(city).set('chat:1', walker(3, 4));
        // The lot reads the same walkers (it draws them where they are) but its retire pass is gated off: the city keeps them.
        expect(figureWalkers(lot).get('chat:1')).toMatchObject({ x: 3, z: 4 });
        if (stepsFigures(lot)) retireAbsent(figureWalkers(lot), departedFigures(lot), new Set());
        expect(figureWalkers(city).has('chat:1')).toBe(true);
    });

    it('the city replacing the lot takes the walkers and walks on from where the lot left them', () => {
        const shell = {}, lot = {}, city = {};
        shareFigures(lot, shell, { yields: true });
        expect(stepsFigures(lot)).toBe(true);
        figureWalkers(lot).set('chat:1', walker(1, 2));
        shareFigures(city, shell);
        expect(stepsFigures(city)).toBe(true);
        expect(stepsFigures(lot)).toBe(false);
        expect(figureWalkers(city).get('chat:1')).toMatchObject({ x: 1, z: 2 });
    });

    it('walkers whose holder unmounted go to the next stage that asks', () => {
        const shell = {}, city = {}, lot = {};
        shareFigures(city, shell);
        shareFigures(lot, shell, { yields: true });
        releaseFigures(city);
        expect(stepsFigures(lot)).toBe(true);
    });

    it('a stage with no shell always steps its own walkers', () => {
        expect(stepsFigures({})).toBe(true);
        expect(stepsFigures(null)).toBe(true);
    });
});
