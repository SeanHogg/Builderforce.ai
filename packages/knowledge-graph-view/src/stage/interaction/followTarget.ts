/**
 * What the camera follows when you Follow an agent: its figure where it stands NOW, from the ONE walker-position source
 * (`figureMotion`), so the rig (`rig.follow`, WP-I) tracks the figure as it walks rather than jumping to the stop it walks
 * to. Before its first step the figure is where the crowd puts it. An agent no longer in the crowd ends the follow (null).
 */

import type { FollowTarget } from '@builderforce/stage3d/kit';
import type { ActivityLayout } from '../agents/AgentLayer';
import { figureAt, figureWalkers } from '../agents/figureMotion';

export function followTargetOf(stage: object, agentId: string, crowd: () => Pick<ActivityLayout, 'frame'> | null): FollowTarget {
    const walkers = figureWalkers(stage);
    return () => {
        const pose = crowd()?.frame.poses.find((p) => p.agentId === agentId);
        if (!pose) return null;
        const at = figureAt(walkers, agentId, pose)!;
        return { x: at.x, y: at.y, z: at.z };
    };
}
