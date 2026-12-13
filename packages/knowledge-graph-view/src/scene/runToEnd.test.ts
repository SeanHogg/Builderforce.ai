import { describe, expect, it } from 'vitest';
import { runToEnd } from './layout3d';

describe('runToEnd', () => {
    it('regression: steps a task until step() answers true, then answers its result once', () => {
        let steps = 0;
        const out = runToEnd({ step: () => ++steps >= 3, result: () => `done:${steps}` });
        expect(out).toBe('done:3');
    });
});
