import { describe, expect, it } from 'vitest';
import { figureWalkers } from '../agents/figureMotion';
import { followTargetOf } from './followTarget';

const crowd = (poses: { agentId: string; x: number; y: number; z: number }[]) =>
    ({ frame: { poses: poses.map((p, index) => ({ ...p, index, yaw: 0 })) } }) as never;

describe('the follow target', () => {
    it('regression: Follow tracks the figure where it walks now (its walker), not the stop the crowd sends it to', () => {
        const stage = {};
        let layout = crowd([{ agentId: 'a1', x: 10, y: 0, z: 10 }]);
        const target = followTargetOf(stage, 'a1', () => layout);
        // Before its first step: where the crowd puts it.
        expect(target()).toEqual({ x: 10, y: 0, z: 10 });
        figureWalkers(stage).set('a1', { x: 4, y: 0, z: 6, yaw: 0, phase: 0, moving: true });
        expect(target()).toEqual({ x: 4, y: 0, z: 6 });
        // The agent leaves the crowd: the follow ends.
        layout = crowd([]);
        expect(target()).toBeNull();
    });
});
