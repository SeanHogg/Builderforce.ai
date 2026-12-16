import { describe, expect, it } from 'vitest';
import { BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { composeInstance, finishInstances, writeInstance } from './instanceMatrix';

const mesh = (count: number) => new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), count);

describe('the instance-matrix writer', () => {
    it('regression: composing reuses ONE scratch matrix (no allocation per call)', () => {
        const a = composeInstance(1, 2, 3);
        const b = composeInstance(4, 5, 6, Math.PI, 2);
        expect(b).toBe(a);
    });

    it('regression: writes the place, the yaw and the scale of a copy', () => {
        const target = mesh(2);
        writeInstance(target, 1, 1, 2, 3, Math.PI / 2, 2, 3, 4);
        const read = new Matrix4();
        target.getMatrixAt(1, read);
        const at = new Vector3(), turn = new Quaternion(), size = new Vector3();
        read.decompose(at, turn, size);
        expect(at.toArray()).toEqual([1, 2, 3]);
        expect(size.x).toBeCloseTo(2);
        expect(size.y).toBeCloseTo(3);
        expect(size.z).toBeCloseTo(4);
        // A quarter turn about y sends +x to -z.
        const x = new Vector3(1, 0, 0).applyQuaternion(turn);
        expect(x.x).toBeCloseTo(0);
        expect(x.z).toBeCloseTo(-1);
        target.dispose();
    });

    it('regression: one scale value scales evenly, and a quaternion turn is used as given', () => {
        const flat = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
        const at = new Vector3(), turn = new Quaternion(), size = new Vector3();
        composeInstance(0, 0, 0, flat, 5).decompose(at, turn, size);
        expect(size.toArray().map((v) => Math.round(v * 1e6) / 1e6)).toEqual([5, 5, 5]);
        expect(turn.angleTo(flat)).toBeCloseTo(0);
    });

    it('regression: finishing sets the drawn count and flags the upload', () => {
        const target = mesh(4);
        const version = target.instanceMatrix.version;
        finishInstances(target, 3);
        expect(target.count).toBe(3);
        expect(target.instanceMatrix.version).toBeGreaterThan(version);
        target.dispose();
    });
});
