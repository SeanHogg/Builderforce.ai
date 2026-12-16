import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { UNRESOLVED_GREY, writeShaderTones } from './shaderTones';

describe('writeShaderTones', () => {
    it('regression: an unresolved tone paints the mid-grey marker without a hex literal; a resolved one its own colour', () => {
        const into = [new Vector3(), new Vector3()];
        writeShaderTones(['a', 'b'] as const, { b: 'rgb(255, 0, 0)' }, into);
        expect(into[0]!.toArray()).toEqual([UNRESOLVED_GREY, UNRESOLVED_GREY, UNRESOLVED_GREY]);
        expect(into[1]!.x).toBeCloseTo(1);
        expect(into[1]!.y).toBeCloseTo(0);
    });
});
