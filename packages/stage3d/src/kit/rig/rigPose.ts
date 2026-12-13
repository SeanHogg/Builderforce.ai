/**
 * The camera rig's view types and the camera pose they resolve to. Pure: `fillPose` rewrites the ONE scratch pose the
 * frame loop reads every frame (no allocation); `RigController.pose()` calls it.
 */
import { orbitBasis, type OrbitPose } from '../projection';
import { CAMERA_DISTANCE } from './rigMath';

export interface RigView { cx: number; cz: number; zoom: number }
export interface RigPose {
    projection: 'orthographic' | 'perspective';
    position: [number, number, number]; target: [number, number, number]; up: [number, number, number];
    /** Orthographic zoom (1 for perspective). */
    zoom: number;
    /** Perspective vertical field of view, degrees. */
    fov: number;
}
/** An orbit view in world terms (no box size). */
export type OrbitState = Omit<OrbitPose, 'width' | 'height'>;

/**
 * Rewrites `p` (and the `fwd` scratch) for the current view: `orbit` set ⇒ the perspective orbit pose; otherwise the
 * orthographic ground view tilted by `tilt` degrees.
 */
export function fillPose(p: RigPose, fwd: number[], orbit: Readonly<OrbitPose> | null, view: Readonly<RigView>, tilt: number): Readonly<RigPose> {
    if (orbit) {
        orbitBasis(orbit, p.position, p.up, fwd);
        p.target[0] = orbit.tx; p.target[1] = orbit.ty; p.target[2] = orbit.tz;
        p.projection = 'perspective'; p.zoom = 1; p.fov = orbit.fov;
        return p;
    }
    const a = (tilt * Math.PI) / 180;
    p.projection = 'orthographic';
    p.position[0] = view.cx; p.position[1] = CAMERA_DISTANCE * Math.cos(a); p.position[2] = view.cz + CAMERA_DISTANCE * Math.sin(a);
    p.target[0] = view.cx; p.target[1] = 0; p.target[2] = view.cz;
    p.up[0] = 0; p.up[1] = 0; p.up[2] = -1;
    p.zoom = view.zoom;
    return p;
}
