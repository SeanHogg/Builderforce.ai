/**
 * The world's decorative idle loop (fidelity inventory §4): any object's idle motion (a landmark's spin, a kiosk's cursor
 * blink, a lot's beacon pulse) steps on the stage's frames through `useIdleLoop`. The stage renders on demand, so the loop
 * asks for its next frame at the decorative pace (`framePace.ts`), and asks for none while its step is null (reduced motion,
 * or nothing to move): the object then holds its rest pose.
 */

import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useIdleFrames } from '../framePace';

/** A long gap (a hidden tab) never jumps a spin forward by more than this, seconds. */
export const MAX_IDLE_STEP_S = 0.1;

/** A step of the loop: `now` and the clamped `dt`, seconds. */
export type IdleStep = (now: number, dt: number) => void;

/** Runs `step` on every frame while `step` is set, and keeps the frames coming at the decorative pace. */
export function useIdleLoop(step: IdleStep | null): void {
    const invalidate = useThree((state) => state.invalidate);
    const askNext = useIdleFrames();
    useFrame((state, delta) => {
        if (!step) return;
        step(state.clock.elapsedTime, Math.min(delta, MAX_IDLE_STEP_S));
        askNext();
    });
    // The first frame after the loop starts (or stops, to settle the rest pose).
    const running = step !== null;
    useEffect(() => { invalidate(); }, [running, invalidate]);
}
