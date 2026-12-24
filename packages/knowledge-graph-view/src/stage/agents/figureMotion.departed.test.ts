import { describe, expect, it } from 'vitest';
import { spawnWalker, stepWalker, type Walker } from '@builderforce/agent-world/stage';
import { DEPARTED_MEMORY, arrivalFrom, departedFigures, figureWalkers, retireAbsent, returningFrom, shareFigures } from './figureMotion';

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

    it('regression: a new turn\'s sub-agent with a reused id still walks out from its parent', () => {
        const walkers = figureWalkers(null), departed = departedFigures(null);
        const parent = { x: 0, y: 0, z: 0 };
        // Turn 1's child 1 worked at a kiosk, then left with its turn.
        walkers.set('child:7:child:1', walker(12, -3));
        retireAbsent(walkers, departed, new Set());
        // Turn 2's child 1: the same id, a different agent. It appears at its parent (M:3658), not at turn 1's kiosk.
        expect(arrivalFrom({ id: 'child:7:child:1', parentId: 'chat:7' }, departed, () => parent)).toBe(parent);
        expect(departed.has('child:7:child:1')).toBe(false);
        // A crew member keeps the gate entrance too.
        walkers.set('crew:1', walker(5, 5));
        retireAbsent(walkers, departed, new Set());
        const gate = { x: 40, y: 0, z: 0 };
        expect(arrivalFrom({ id: 'crew:1', crew: true }, departed, () => gate)).toBe(gate);
    });

    it('a returning top-level agent walks on from where it left; a first arrival takes its entrance', () => {
        const walkers = figureWalkers(null), departed = departedFigures(null);
        walkers.set('chat:7', walker(2, 3));
        retireAbsent(walkers, departed, new Set());
        expect(arrivalFrom({ id: 'chat:7' }, departed, () => undefined)).toEqual({ x: 2, y: 0, z: 3 });
        expect(arrivalFrom({ id: 'chat:7' }, departed, () => undefined)).toBeUndefined();
    });

    it('one departed memory per stage, like its walkers', () => {
        const stage = {};
        expect(departedFigures(stage)).toBe(departedFigures(stage));
        expect(departedFigures({})).not.toBe(departedFigures(stage));
    });
});
