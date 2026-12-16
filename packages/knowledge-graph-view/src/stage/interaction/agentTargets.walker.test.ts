import { describe, expect, it } from 'vitest';
import type { ActivityLayout } from '../agents/AgentLayer';
import { agentTargets } from './targets';

describe('agent targets follow the walking figure', () => {
    const crowd = { unit: 1, shown: [{ id: 'a1', role: 'Coder' }, { id: 'a2', role: 'Tester' }],
        frame: { poses: [{ agentId: 'a1', index: 0, x: 10, y: 0, z: 10, yaw: 0 }, { agentId: 'a2', index: 1, x: 3, y: 0, z: 1, yaw: 0 }] } } as unknown as ActivityLayout;

    it('regression: an agent\'s badge box sits on its figure where it is now, not on the stop it walks to; a figure not drawn yet stands on its pose', () => {
        const walking = new Map([['a1', { x: 2, y: 0, z: 4 }]]);
        const [a1, a2] = agentTargets(crowd, { agents: [], cards: [] }, () => -1, (id) => walking.get(id));
        const centre = (t: typeof a1) => [(t!.min[0] + t!.max[0]) / 2, (t!.min[2] + t!.max[2]) / 2];
        expect(centre(a1)).toEqual([2, 4]);
        expect(centre(a2)).toEqual([3, 1]);
    });
});
