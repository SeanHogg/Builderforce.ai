import { describe, expect, it } from 'vitest';
import { spawnWalker, stepWalker, type Walker } from '@builderforce/agent-world/stage';
import { DEPARTED_MEMORY, departedFigures, figureWalkers, retireAbsent, returningFrom, shareFigures } from './figureMotion';

const walker = (x: number, z: number): Walker => ({ x, y: 0, z, yaw: 0, phase: 0, moving: false });

describe('a figure that leaves the stage and comes back', () => {
    it('regression: a chat agent whose run ended and restarted walks on from where it left, not from its new target', () => {
        const walkers = figureWalkers(null), departed = departedFigures(null);
        walkers.set('chat:1', walker(4, 2));
        // The run ends: the agent leaves the crowd.
        retireAbsent(walkers, departed, new Set());
        expect(walkers.has('chat:1')).toBe(false);
        // The next run: it joins again, its target the Terminal's door.
        const target = { x: 20, y: 0, z: -6 };
        const back = spawnWalker(target, returningFrom(departed, 'chat:1'));
        expect(back).toMatchObject({ x: 4, z: 2 });
        const stepped = stepWalker(back, target, 0.1, { speed: 6.4 });
        expect(stepped.moving).toBe(true);
        expect(stepped.x).not.toBe(target.x);
        // The memory is used up: a later first arrival is a first arrival.
        expect(returningFrom(departed, 'chat:1')).toBeUndefined();
    });

    it('regression: agents still on the stage keep their walkers', () => {
        const walkers = figureWalkers(null), departed = departedFigures(null);
        walkers.set('a', walker(1, 1));
        walkers.set('b', walker(2, 2));
        retireAbsent(walkers, departed, new Set(['a']));
        expect([...walkers.keys()]).toEqual(['a']);
        expect([...departed.keys()]).toEqual(['b']);
    });

    it('remembers a bounded number of departures, forgetting the oldest first', () => {
        const walkers = figureWalkers(null), departed = departedFigures(null);
        for (let i = 0; i <= DEPARTED_MEMORY; i += 1) walkers.set(`agent:${i}`, walker(i, 0));
        retireAbsent(walkers, departed, new Set());
        expect(departed.size).toBe(DEPARTED_MEMORY);
        expect(departed.has('agent:0')).toBe(false);
        expect(departed.get(`agent:${DEPARTED_MEMORY}`)).toEqual({ x: DEPARTED_MEMORY, y: 0, z: 0 });
    });

    it('regression: a remade stage (a new renderer, so a new bus) in the same World shell keeps every figure where it stood', () => {
        const shell = {}, lot = {}, city = {};
        shareFigures(lot, shell);
        figureWalkers(lot).set('chat:1', walker(3, 4));
        retireAbsent(figureWalkers(lot), departedFigures(lot), new Set(['chat:1']));
        // The lot gives way to the project's city: a different stage bus, the same shell.
        shareFigures(city, shell);
        expect(figureWalkers(city).get('chat:1')).toMatchObject({ x: 3, z: 4 });
        expect(departedFigures(city)).toBe(departedFigures(lot));
    });

    it('a stage outside any World shell keeps its own figures, and can be unbound back to them', () => {
        const shell = {}, stage = {};
        figureWalkers(stage).set('a', walker(1, 1));
        shareFigures(stage, shell);
        expect(figureWalkers(stage).has('a')).toBe(false);
        shareFigures(stage, null);
        expect(figureWalkers(stage).has('a')).toBe(true);
    });

    it('one departed memory per stage, like its walkers', () => {
        const stage = {};
        expect(departedFigures(stage)).toBe(departedFigures(stage));
        expect(departedFigures({})).not.toBe(departedFigures(stage));
    });
});
