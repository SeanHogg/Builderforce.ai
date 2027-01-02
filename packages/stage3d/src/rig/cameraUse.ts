/**
 * Whether a rig's camera was used since its view was framed. The rig itself says if the view was moved (`userMoved`), but not that it
 * was moved and then fitted, or only fitted: a Fit is a use too, and here it is remembered as one until the next framing.
 */

import type { RigController } from '../kit/rig/rig';

const used = new WeakSet<RigController>();

export const isCameraUsed = (rig: RigController): boolean => used.has(rig) || rig.userMoved;

/** For a use the rig does not tell: a Fit, or the host saying that the view is the person's now. */
export const markCameraUsed = (rig: RigController): void => { used.add(rig); };

/** The view was framed: nobody has used the camera on it yet. */
export const cameraFramed = (rig: RigController): void => { used.delete(rig); };

/** Remembers every move of the view from now on; gives the way to stop. */
export const watchCameraUse = (rig: RigController): (() => void) => rig.subscribe(() => { if (rig.userMoved) markCameraUsed(rig); });
