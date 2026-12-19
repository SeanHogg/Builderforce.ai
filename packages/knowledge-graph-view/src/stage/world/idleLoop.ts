/**
 * The world's decorative idle loop (fidelity inventory §4): any object's idle motion (a landmark's spin, a kiosk's cursor
 * blink, a lot's beacon pulse) steps on the stage's frames through `useIdleLoop`. The stage renders on demand, so the loop
 * asks for its next frame at most every {@link IDLE_FRAME_MS} (decorative motion at ≤ 30 fps, as the stage's own pulse), and
 * asks for none while its step is null (reduced motion, or nothing to move): the object then holds its rest pose.
 */

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

/** Decorative frames: ≤ 30 per second. */
export const IDLE_FRAME_MS = 33;
/** A long gap (a hidden tab) never jumps a spin forward by more than this, seconds. */
export const MAX_IDLE_STEP_S = 0.1;

/** A step of the loop: `now` and the clamped `dt`, seconds. */
export type IdleStep = (now: number, dt: number) => void;

/** Runs `step` on every frame while `step` is set, and keeps the frames coming at the decorative rate. */
export function useIdleLoop(step: IdleStep | null): void {
    const invalidate = useThree((state) => state.invalidate);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useFrame((state, delta) => {
        if (!step) return;
        step(state.clock.elapsedTime, Math.min(delta, MAX_IDLE_STEP_S));
        if (!timer.current) timer.current = setTimeout(() => { timer.current = null; invalidate(); }, IDLE_FRAME_MS);
    });
    // The first frame after the loop starts (or stops, to settle the rest pose).
    const running = step !== null;
    useEffect(() => { invalidate(); }, [running, invalidate]);
    useEffect(() => () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
    }, []);
}
