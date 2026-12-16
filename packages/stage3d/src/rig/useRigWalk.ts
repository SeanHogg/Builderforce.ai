/**
 * Walk mode on the stage's ONE rig, third person (the mockup's): the camera drops behind "you" — the walker stands at the
 * orbit target, faces the camera's heading, and the camera follows it at the walking pitch and distance — and WASD / the
 * arrows walk it along the ground in that heading (`groundPanBy`, which clamps to the fitted content). No second renderer
 * and no physics: this is the same key set the Room's walker reads (`walkerInput`). Turning is the rig's own drag, which
 * only turns while walking.
 *
 * The figure is attached through the rig, not this hook: `rig.walker` is the pose to draw (`x`, `z`, `heading`, and
 * `moving` while a key is held, for the stride), null when not walking. Reduced motion drops into the pose without a tween.
 */
import { useEffect, useRef } from 'react';
import { now, TWEEN_MS } from '../kit/tween';
import type { RigController } from '../kit/rig/rig';
import { defaultIsTypingTarget } from '../dom/isTypingTarget';
import { MOVEMENT_KEYS, clearKeys, movementIntent, pressKey, releaseKey } from '../walk/walkerInput';

/** The longest frame step walked in one go (s), so a stalled tab does not teleport the view. */
const MAX_STEP_S = 0.1;

export interface RigWalkOptions {
    active: boolean;
    /** World units per second. */
    speed: number;
    /** Camera distance of the walking pose, in world units; absent = the rig's default. */
    distance?: number;
    reducedMotion: boolean;
    isTypingTarget?: (target: EventTarget | null) => boolean;
    /** Walking needs the 3D world: asked when the rig is not an orbit. */
    onExit?(): void;
    invalidate(): void;
}

export function useRigWalk(rig: RigController, o: RigWalkOptions): void {
    const opts = useRef(o);
    opts.current = o;
    const { active } = o;

    useEffect(() => {
        if (!active) return undefined;
        const ms = (): number => (opts.current.reducedMotion ? 0 : TWEEN_MS);
        if (!rig.orbiting) { opts.current.onExit?.(); return undefined; }
        rig.walkView(now(), ms(), opts.current.distance);
        opts.current.invalidate();

        let frame = 0, last = 0;
        const step = (): void => {
            // Our own clock: the rAF timestamp's origin is not guaranteed to match `performance.now()`.
            const t = performance.now();
            const dt = Math.min(MAX_STEP_S, Math.max(0, (t - last) / 1000));
            last = t;
            const { x, z } = movementIntent();
            const moving = x !== 0 || z !== 0;
            if (rig.walkerMoving !== moving) { rig.walkerMoving = moving; opts.current.invalidate(); }
            if (!moving) { frame = 0; return; }
            const px = opts.current.speed * dt * rig.pxPerWorld;
            // The pad's z is −1 forward; the ground pan's dy is +1 forward, and its dx is +1 to the left.
            rig.groundPanBy(-x * px, -z * px);
            opts.current.invalidate();
            frame = requestAnimationFrame(step);
        };
        const wake = (): void => {
            if (frame) return;
            last = performance.now();
            frame = requestAnimationFrame(step);
        };
        const typing = (t: EventTarget | null): boolean => (opts.current.isTypingTarget ?? defaultIsTypingTarget)(t);
        const onDown = (e: KeyboardEvent): void => {
            if (e.metaKey || e.ctrlKey || e.altKey || !MOVEMENT_KEYS.has(e.code) || typing(e.target)) return;
            e.preventDefault();
            pressKey(e.code);
            wake();
        };
        const onUp = (e: KeyboardEvent): void => { if (MOVEMENT_KEYS.has(e.code)) releaseKey(e.code); };
        const drop = (): void => clearKeys();
        const onHidden = (): void => { if (document.hidden) clearKeys(); };
        // Capture, before the canvas's arrow-key orbit (which skips a prevented key), so an arrow walks and does not also turn.
        window.addEventListener('keydown', onDown, true);
        window.addEventListener('keyup', onUp);
        window.addEventListener('blur', drop);
        document.addEventListener('visibilitychange', onHidden);
        return () => {
            window.removeEventListener('keydown', onDown, true);
            window.removeEventListener('keyup', onUp);
            window.removeEventListener('blur', drop);
            document.removeEventListener('visibilitychange', onHidden);
            if (frame) cancelAnimationFrame(frame);
            clearKeys();
            rig.endWalk();
            rig.fit(now(), ms());
            opts.current.invalidate();
        };
    }, [active, rig]);
}
