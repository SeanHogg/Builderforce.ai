/**
 * The landmarks' idle loops (fidelity inventory §4): the drone hovers and turns, the globe turns, the knowledge brain
 * spins inside its orbiting orbs, the sources light blinks while an agent reads there. The motion is pure (below, tested);
 * `useIdleLoop` steps it on the stage's frames. The stage renders on demand, so the loop asks for its next frame at most
 * every {@link IDLE_FRAME_MS} (decorative motion at ≤ 30 fps, as the stage's own pulse), and asks for none under reduced
 * motion: the landmarks then hold their rest pose.
 */

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Triple } from './landmarkSites';

/** The design's rates (M:3627, M:2851, M:3179, M:3626). */
export const IDLE = {
    droneY: 1.9, droneBob: 0.12, droneBobRate: 2, droneSpin: 0.6,
    globeSpin: 0.4,
    brainY: 2.3, brainSpinY: 0.5, brainSpinX: 0.2,
    orbRadius: 1.9, orbRise: 0.5, orbRate: 0.6, orbCount: 6,
    blinkRate: 10,
} as const;

/** Decorative frames: ≤ 30 per second. */
export const IDLE_FRAME_MS = 33;
/** A long gap (a hidden tab) never jumps a spin forward by more than this, seconds. */
export const MAX_IDLE_STEP_S = 0.1;

/** The drone's height over its plinth at `now` seconds. */
export function droneHeight(now: number): number {
    return IDLE.droneY + Math.sin(now * IDLE.droneBobRate) * IDLE.droneBob;
}

/** Where the `i`th knowledge orb is at `now` seconds, in the brain's group. */
export function orbAt(now: number, i: number): Triple {
    const angle = now * IDLE.orbRate + i * ((Math.PI * 2) / IDLE.orbCount);
    return [Math.cos(angle) * IDLE.orbRadius, IDLE.brainY + Math.sin(angle * 1.7 + i) * IDLE.orbRise, Math.sin(angle) * IDLE.orbRadius];
}

/** The sources light is on: an agent reads there and the blink is in its lit half. Without motion it stays on while read. */
export function sourcesLit(now: number, busy: boolean, motion: boolean): boolean {
    return busy && (!motion || Math.sin(now * IDLE.blinkRate) > 0);
}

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
