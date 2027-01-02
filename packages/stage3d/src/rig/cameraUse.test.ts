import { describe, expect, it } from 'vitest';
import { RigController } from '../kit/rig/rig';
import { cameraFramed, isCameraUsed, markCameraUsed, watchCameraUse } from './cameraUse';

describe('whether the camera was used since its view was framed', () => {
    it('is not, until the view is moved or the host says so, and is not again once it is framed', () => {
        const rig = new RigController();
        expect(isCameraUsed(rig)).toBe(false);
        markCameraUsed(rig);
        expect(isCameraUsed(rig)).toBe(true);
        expect(isCameraUsed(new RigController())).toBe(false);
        cameraFramed(rig);
        expect(isCameraUsed(rig)).toBe(false);
        rig.panBy(10, 0);
        expect(isCameraUsed(rig)).toBe(true);
    });

    it('remembers a move that a Fit took back, only while it watches', () => {
        const rig = new RigController(), stop = watchCameraUse(rig);
        rig.panBy(10, 0);
        rig.fit(0, 0);
        expect(rig.userMoved).toBe(false);
        expect(isCameraUsed(rig)).toBe(true);
        stop();
        cameraFramed(rig);
        rig.panBy(10, 0);
        rig.fit(0, 0);
        expect(isCameraUsed(rig)).toBe(false);
    });
});
