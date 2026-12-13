import { describe, expect, it } from 'vitest';
import { layout2d, layout2dTask } from './graph2d/layout2d';
import { runToEnd } from './idle';
import { layout3d, layoutTask } from './scene/layout3d';

describe('runToEnd', () => {
    it('steps the task until it reports done, then returns its result', () => {
        let steps = 0;
        const task = { step: () => ++steps >= 4, result: () => `done after ${steps}` };
        expect(runToEnd(task)).toBe('done after 4');
        expect(steps).toBe(4);
    });

    it('regression: layout3d and layout2d still equal their stepped tasks driven by runToEnd', () => {
        const nodes = [
            { ref: 'a', importance: 1 },
            { ref: 'b', importance: 0.5 },
        ] as never;
        expect(layout3d('root', nodes, [])).toEqual(runToEnd(layoutTask('root', nodes, [])));
        expect(layout2d('root', nodes, [])).toEqual(runToEnd(layout2dTask('root', nodes, [])));
    });
});
