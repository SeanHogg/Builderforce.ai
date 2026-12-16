/** A camera model for the rig's tests: the pitch climbs linearly from 30° at distance 10 to 80° at 200; heights sink from 75°. */
import type { CameraModel } from './rigMath';

export const TEST_MODEL: CameraModel = {
    distance: [10, 200], pitch: [12, 88], lean: [-30, 30],
    pitchAt: (d) => 30 + ((d - 10) / 190) * 50,
    extrudeAt: (p) => (p >= 75 ? 0.1 : 1),
    flat: 200, solid: 50, turnDegPerPx: 0.5, leanDegPerPx: 0.25, wheelRate: 0.001,
};
