/**
 * How often decoration may ask for a frame. A spin, a pulse or a crane never needs more than ~30 a second, and on a machine that
 * draws slowly it takes a share of the page's time, not all of it: the wait grows with what the last frame cost, so a press, a
 * hover or a keystroke always finds the page free. Motion a person follows (the camera, somebody walking) is not paced.
 *
 * One ask is pending per stage, whoever asks: two decorations never draw two frames where one shows both.
 */

import { useThree } from '@react-three/fiber';
import { now } from '@builderforce/stage3d/kit';

/** Decorative frames: ≤ 30 per second. */
export const IDLE_FRAME_MS = 33;
/** The page is free for this many times as long as the last frame kept it. */
const REST_SHARE = 3;
/** However slow the machine, decoration still moves this often. */
export const MAX_IDLE_FRAME_MS = 1000;

/** What a frame costs the page: from its start to the first moment the page can do something else. */
export class FrameCost {
    private from = 0;
    private cost = 0;
    private measuring = false;

    /** A frame starts. Several stages in one frame are one measure. */
    readonly begin = (): void => {
        if (this.measuring) return;
        this.measuring = true;
        this.from = now();
        setTimeout(this.end, 0);
    };

    private readonly end = (): void => {
        this.measuring = false;
        this.cost = now() - this.from;
    };

    /** How long decoration waits before its next frame, ms. */
    rest(): number {
        return Math.min(MAX_IDLE_FRAME_MS, this.cost * REST_SHARE);
    }
}

/** The page's: every stage on it shares the one main thread. */
export const pageFrameCost = new FrameCost();

/** The decorative frames of one stage. */
export class IdleFrames {
    private timer: ReturnType<typeof setTimeout> | null = null;
    private due = 0;

    constructor(private readonly invalidate: () => void, private readonly cost: FrameCost = pageFrameCost) {}

    /** Asks for the next frame, no sooner than `least` ms from now. An earlier ask that is pending stands. */
    readonly ask = (least: number = IDLE_FRAME_MS): void => {
        const wait = Math.max(least, this.cost.rest());
        const due = now() + wait;
        if (this.timer !== null) {
            if (this.due <= due) return;
            clearTimeout(this.timer);
        }
        this.due = due;
        this.timer = setTimeout(this.fire, wait);
    };

    private readonly fire = (): void => {
        this.timer = null;
        this.invalidate();
    };
}

/** By the stage's own `invalidate`, which lives as long as the stage. */
const stages = new WeakMap<() => void, IdleFrames>();

/** Asks this stage for its next decorative frame (stable: call it from `useFrame`). */
export function useIdleFrames(): IdleFrames['ask'] {
    const invalidate = useThree((state) => state.invalidate);
    let frames = stages.get(invalidate);
    if (!frames) stages.set(invalidate, frames = new IdleFrames(invalidate));
    return frames.ask;
}
