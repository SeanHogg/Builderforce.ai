import { Matrix4, Vector3 } from 'three';
import { AVATAR_BODY, AVATAR_FOOT_OFFSET, AVATAR_PART_COUNT, AVATAR_PIVOT, composeAvatarParts, type AvatarPose } from './avatarBody';
import { describe, expect, it } from 'vitest';

const still: AvatarPose = { limbs: { headX: 0, headY: 0, armL: 0, armR: 0, legL: 0, legR: 0 }, drop: 0, scale: 1 };
const centres = (pose: AvatarPose, root = new Matrix4()) => {
    const out: Vector3[] = [];
    composeAvatarParts(root, pose, (part, matrix) => { out[part] = new Vector3().setFromMatrixPosition(matrix); });
    return out;
};

describe('composeAvatarParts', () => {
    it('writes one matrix per part, at the merged body\'s centres when nothing turns', () => {
        const at = centres(still);
        expect(at).toHaveLength(AVATAR_PART_COUNT);
        AVATAR_BODY.forEach((part, i) => {
            expect(at[i]!.x).toBeCloseTo(part.at[0]);
            expect(at[i]!.y).toBeCloseTo(part.at[1] + AVATAR_FOOT_OFFSET);
            expect(at[i]!.z).toBeCloseTo(part.at[2]);
        });
    });

    it('swings a leg about its hip pivot, leaving the torso where it was', () => {
        const swung = centres({ ...still, limbs: { ...still.limbs, legL: Math.PI / 2 } });
        const leg = AVATAR_BODY.findIndex(p => p.joint === 'legL'), torso = AVATAR_BODY.findIndex(p => p.joint === 'root');
        const hip = AVATAR_PIVOT.legL, reach = hip[1] - AVATAR_BODY[leg]!.at[1];
        expect(swung[leg]!.y).toBeCloseTo(hip[1] + AVATAR_FOOT_OFFSET);
        expect(Math.abs(swung[leg]!.z)).toBeCloseTo(reach);
        expect(swung[torso]!.y).toBeCloseTo(AVATAR_BODY[torso]!.at[1] + AVATAR_FOOT_OFFSET);
    });

    it('lowers a sitting figure and follows the root transform', () => {
        const root = new Matrix4().makeTranslation(5, 0, -2);
        const sat = centres({ ...still, drop: .42 }, root);
        expect(sat[3]!.x).toBeCloseTo(5);
        expect(sat[3]!.y).toBeCloseTo(AVATAR_BODY[3]!.at[1] + AVATAR_FOOT_OFFSET - .42);
    });
});
