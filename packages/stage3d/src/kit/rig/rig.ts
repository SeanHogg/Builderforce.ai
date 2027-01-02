/**
 * Owns the stage camera's ground and orbit views. Gestures, the R3F frame loop and picking all read this pose.
 * Placement transitions tween in perspective orbit space and land in the requested projection.
 * Reduced motion skips the tween. The caller supplies the frame clock. The state and its read side are `RigState`
 * (`rigState.ts`); this class is the moves: home, fit, zoom, fly, pan, orbit, Flat, walk and follow.
 */

import { RESTING_DEPTH } from '../depth';
import { now as clock, TWEEN_MS } from '../tween';
import { orbitDistanceFor, fittedOrbitDistance } from '../projection';
import type { CameraRig } from '../types';
import type { OrbitState, RigView } from './rigPose';
import {
    approach, blendOrbit, clamp, coupledPitch, DOLLY_MAX, DOLLY_MIN, FLAT_PITCH, flyEase, followSettled, followStep, lerp,
    MAX_ZOOM_FACTOR, MIN_ZOOM_FACTOR, ORBIT_DEG_PER_PX, WALK_DISTANCE, WALK_PITCH, type CameraModel, type FollowOptions,
} from './rigMath';
import { RigState, type FollowTarget, type GroundExtent } from './rigState';

export { CAMERA_DISTANCE, DEFAULT_FOV, FLAT_PITCH, MAX_ZOOM_FACTOR, MIN_ZOOM_FACTOR, ORBIT_DEG_PER_PX, ORBIT_KEY_DEG } from './rigMath';
export { approach, coupledPitch, flyEase, followSettled, followStep, WALK_PITCH, WHEEL_ZOOM, type CameraModel, type FollowOptions, type FollowPose } from './rigMath';
export type { FollowTarget, RigPointers, WalkerPose } from './rigState';
export type { OrbitState, RigPose, RigView } from './rigPose';

export class RigController extends RigState {
    /**
     * Adopts a placement's camera behaviour (null drops it): the pitch now follows the distance, and the drag, wheel and
     * dolly use the model's rates and limits. Applied at once, without a tween.
     */
    setCameraModel(model: CameraModel | null): void {
        this.model = model;
        this.lean = 0;
        if (model && this.kind === 'orbit') {
            const fix = (o: OrbitState) => { const distance = clamp(o.distance, ...model.distance); return { ...o, distance, pitch: coupledPitch(model, distance, 0) }; };
            this.orbitHome = fix(this.orbitHome);
            if (!this.walking) this.orbit = fix(this.orbit);
        }
        this.changed();
    }

    /** A room's dimensions may change independently of the orbit's panned target. */
    setOrbitLimits(distance: readonly [number, number], tilt: [number, number]): void {
        this.distanceBounds = distance;
        this.orbitTiltBounds = tilt;
        this.tiltRange = tilt;
        if (!this.orbiting) return;
        const constrain = (pose: OrbitState) => ({
            ...pose, distance: clamp(pose.distance, ...distance), pitch: clamp(pose.pitch, ...tilt),
        });
        this.restingPitch = clamp(this.restingPitch, ...tilt);
        this.orbitHome = constrain(this.orbitHome);
        this.orbit = constrain(this.orbit);
        this.changed();
    }

    /**
     * A new placement's home: tween to it (`ms` 0 jumps), forgetting the person's pan, zoom and orbit. `rig.view`
     * present ⇒ an orbit home looking at `rig.home.target`.
     */
    setHome(home: RigView, rig: Pick<CameraRig, 'depth' | 'home' | 'view'>, width: number, height: number, now: number, ms: number = TWEEN_MS): void {
        this.zoomRequested = false;
        this.width = width; this.height = height;
        this.moved = false; this.reframed = false;
        this.followTarget = null; this.lean = 0;
        this.depthFrom = this.depthUniform;
        const wasOrbit = this.kind === 'orbit';
        // The FIRST ground home is already at the resting depth: no extrude tween from flat on first paint.
        this.depthT = ms > 0 && !(!wasOrbit && !rig.view && this.depthFrom === RESTING_DEPTH) ? 0 : 1;
        const fromOrbit = this.liveOrbit(rig.view?.fov);
        this.tiltRange = this.orbitTiltBounds ?? rig.depth.tilt;
        this.home = home;
        if (rig.view) {
            this.setOrbitHome(rig.home.target, rig.view, width, height);
            this.kind = 'orbit';
            this.goOrbit(fromOrbit, this.orbitHome, now, ms);
            return;
        }
        this.kind = 'ground';
        if (wasOrbit && ms > 0) {
            // Orbit → ground: tween in orbit space to the ground home's perspective twin, then land orthographic.
            this.view = home; this.target = home;
            this.goOrbit(fromOrbit, this.groundTwin(home, fromOrbit.fov), now, ms);
            return;
        }
        this.blend = null;
        this.go(home, now, ms);
    }

    private setOrbitHome(t: CameraRig['home']['target'], view: NonNullable<CameraRig['view']>, width: number, height: number): void {
        this.restingPitch = clamp(view.pitch, ...this.tiltRange);
        this.fitView = view;
        this.flatDepth = view.flatDepth;
        const fitted = fittedOrbitDistance(view, width, height), m = this.model;
        const bounds = m?.distance ?? this.distanceBounds;
        // A camera model's Flat is a distance (far = top-down), not a pitch: the pitch follows the distance.
        const distance = m && this.flatNow ? m.flat : bounds ? clamp(fitted, ...bounds) : fitted;
        const pitch = m ? coupledPitch(m, distance, 0) : this.flatNow ? FLAT_PITCH : this.restingPitch;
        this.orbitHome = { tx: t[0], ty: t[1], tz: t[2], yaw: view.yaw, pitch, distance, fov: view.fov };
    }

    /** What stands on the same ground is another thing now: Fit goes to its home; the view, and a flight under way, go on. */
    moveHome(home: RigView, rig: Pick<CameraRig, 'home' | 'view'>, width: number, height: number): void {
        this.width = width; this.height = height; this.home = home;
        this.moved = true; this.reframed = true;
        if (rig.view) this.setOrbitHome(rig.home.target, rig.view, width, height);
        this.changed();
    }

    /** A container resize under the same placement: re-fit only while the person has not moved the view. */
    resize(home: RigView, width: number, height: number): void {
        this.width = width; this.height = height;
        this.home = home;
        if (!this.moved && this.kind === 'ground') { this.tween.finish(); this.blend = null; this.view = home; this.target = home; }
        // A fitted orbit re-fits to the box's NEW aspect and eases there (yaw and pitch stay), unless the person zoomed or
        // panned: opening the drawer or the code pane never undoes their own framing.
        if (!this.reframed && this.kind === 'orbit' && this.fitView && (this.fitView.radius !== undefined || this.fitView.frameWidth !== undefined)) {
            const distance = fittedOrbitDistance(this.fitView, width, height);
            if (Math.abs(distance - this.orbitHome.distance) > 1e-6) {
                this.orbitHome = { ...this.orbitHome, distance };
                const live = this.liveOrbit();
                this.goOrbit(live, { ...live, tx: this.orbitHome.tx, ty: this.orbitHome.ty, tz: this.orbitHome.tz, distance }, clock(), this.motionMs);
                return;
            }
        }
        this.changed();
    }

    /** Back to the placement's home (the nav's Reset): a follow and a drag's lean are let go. */
    fit(now: number, ms: number = TWEEN_MS): void {
        this.zoomRequested = false;
        this.moved = false; this.reframed = false;
        this.followTarget = null; this.lean = 0;
        if (this.kind === 'orbit') { this.goOrbit(this.orbit, this.orbitHome, now, ms); return; }
        this.go(this.home, now, ms);
    }

    /**
     * Zoom by `factor` about the screen point (`sx`, `sy`) (default: the centre); in orbit, a dolly toward the target, inside
     * the camera model's distance limits when there is one (the pitch follows the distance). Walking holds its distance.
     */
    zoomBy(factor: number, sx = this.width / 2, sy = this.height / 2): void {
        this.zoomRequested = true;
        this.stop();
        if (this.kind === 'orbit') {
            if (this.walking) return; // the mockup's wheel rests while walking
            const h = this.orbitHome.distance;
            const minimum = Math.min(this.orbit.distance, h * (this.flatDepth === undefined ? DOLLY_MIN : 1 / MAX_ZOOM_FACTOR));
            const [lo, hi] = this.model?.distance ?? [this.distanceBounds?.[0] ?? minimum, this.distanceBounds?.[1] ?? h * DOLLY_MAX];
            const distance = clamp(this.orbit.distance / factor, lo, hi);
            if (this.model && this.leanFades) this.lean *= clamp((distance - this.model.solid) / Math.max(1e-6, this.orbit.distance - this.model.solid), 0, 1);
            this.orbit = { ...this.orbit, distance, ...(this.model ? { pitch: coupledPitch(this.model, distance, this.lean) } : {}) };
            this.moved = true; this.reframed = true;
            this.changed();
            return;
        }
        const v = this.view, h = this.home;
        this.focusPoint = [sx, sy];
        const zoom = Math.min(h.zoom * MAX_ZOOM_FACTOR, Math.max(h.zoom * MIN_ZOOM_FACTOR, v.zoom * factor));
        const cos = Math.cos((this.tilt * Math.PI) / 180) || 1;
        // Keep the ground point under (sx, sy) where it is.
        const wx = v.cx + (sx - this.width / 2) / v.zoom, wz = v.cz + (sy - this.height / 2) / (v.zoom * cos);
        this.view = { zoom, cx: wx - (sx - this.width / 2) / zoom, cz: wz - (sy - this.height / 2) / (zoom * cos) };
        this.moved = true;
        this.changed();
    }

    /**
     * Flies the ground view to centre (x, z) at `zoom` px per world unit (clamped like {@link zoomBy}), tweened like a
     * re-home (`ms` 0 jumps). The focus returns to the centre. In orbit, dolly to the requested scale (a camera model also
     * pitches it to the distance's rest). A follow is let go.
     */
    flyTo(x: number, z: number, zoom: number, now: number, ms: number = TWEEN_MS, y = 0): void {
        this.zoomRequested = true;
        this.release();
        const h = this.home;
        this.moved = true;
        this.focusPoint = null;
        if (this.kind === 'orbit') {
            const home = this.orbitHome.distance;
            const [lo, hi] = this.model?.distance ?? [this.distanceBounds?.[0] ?? home / MAX_ZOOM_FACTOR, this.distanceBounds?.[1] ?? home * DOLLY_MAX];
            this.reframed = true;
            this.flyOrbit(clamp(orbitDistanceFor(zoom, this.orbit.fov, this.height), lo, hi), [x, y, z], now, ms);
            return;
        }
        this.go({ cx: x, cz: z, zoom: clamp(zoom, h.zoom * MIN_ZOOM_FACTOR, h.zoom * MAX_ZOOM_FACTOR) }, now, ms);
    }

    /**
     * The mockup's `zoomTo`: flies the orbit to `distance` (world units, inside the limits), and to the target `at` when
     * given (the "frame beside the panel" target); the lean returns to the model's resting pitch. `ms` 0 jumps (reduced
     * motion). Without `at` a follow keeps running. A ground view, and a walk, ignore it.
     */
    dollyTo(distance: number, now: number, ms: number = TWEEN_MS, at?: readonly [number, number, number]): void {
        if (this.kind !== 'orbit' || this.walking) return;
        if (at) this.release(); else this.stop();
        this.zoomRequested = true;
        this.moved = true; this.reframed = true;
        const [lo, hi] = this.model?.distance ?? this.distanceBounds ?? [this.orbitHome.distance / MAX_ZOOM_FACTOR, this.orbitHome.distance * DOLLY_MAX];
        this.flyOrbit(clamp(distance, lo, hi), at, now, ms);
    }

    /** An orbit flight to `distance` (and target `at`), pitched by the model at rest when there is one. */
    private flyOrbit(distance: number, at: readonly [number, number, number] | undefined, now: number, ms: number): void {
        const from = this.liveOrbit();
        this.lean = 0;
        const to = { ...from, distance, ...(at ? { tx: at[0], ty: at[1], tz: at[2] } : {}) };
        if (this.model) to.pitch = coupledPitch(this.model, distance, 0);
        this.goOrbit(from, to, now, ms);
    }

    /**
     * Flies the orbit to look over `at` from `distance`, heading `yaw`, at `pitch` (degrees; as far as the model may lean). Farther
     * out than the model goes, its limit moves there, so the person can zoom back to this view; zooming in lets the lean go.
     */
    flyOver(at: readonly [number, number, number], distance: number, yaw: number, pitch: number, now: number, ms: number = TWEEN_MS): void {
        if (this.kind !== 'orbit') return;
        this.release();
        this.zoomRequested = true; this.moved = true; this.reframed = true;
        const from = this.liveOrbit(), m = this.model && { ...this.model, distance: [this.model.distance[0], Math.max(this.model.distance[1], distance)] as const };
        this.model = m;
        this.lean = m ? clamp(pitch - m.pitchAt(distance), m.lean[0], m.lean[1]) : 0;
        this.leanFades = true;
        const nearest = yaw + 360 * Math.round((from.yaw - yaw) / 360);
        this.goOrbit(from, { ...from, tx: at[0], ty: at[1], tz: at[2], distance, yaw: nearest, pitch: m ? coupledPitch(m, distance, this.lean) : pitch }, now, ms);
    }

    /** Pan by a screen delta in CSS px (ground view); in orbit a drag turns ({@link orbitBy}). */
    panBy(dx: number, dy: number): void {
        if (this.kind === 'orbit') { this.orbitBy(dx, dy); return; }
        this.release();
        const cos = Math.cos((this.tilt * Math.PI) / 180) || 1;
        this.view = { ...this.view, cx: this.view.cx - dx / this.view.zoom, cz: this.view.cz - dy / (this.view.zoom * cos) };
        this.moved = true;
        this.changed();
    }

    /**
     * Moves the view by a screen delta in CSS px WITHOUT rotating, the way a drag moves the content: on the ground a pan;
     * in orbit the target slides along the camera's horizontal right (x) and the world's vertical (y) — so up / down
     * travel through a 3D plane stack. The nav pad and the scroll wheel's pan use it.
     */
    slideBy(dx: number, dy: number): void {
        if (this.kind !== 'orbit') { this.panBy(dx, dy); return; }
        this.release();
        const k = 1 / Math.max(1e-6, this.pxPerWorld), yaw = (this.orbit.yaw * Math.PI) / 180;
        const o = this.orbit;
        this.orbit = { ...o, tx: o.tx - dx * k * Math.cos(yaw), tz: o.tz + dx * k * Math.sin(yaw), ty: o.ty + dy * k };
        this.moved = true; this.reframed = true;
        this.changed();
    }

    /**
     * Orbit by a screen delta in CSS px: yaw with x, pitch with y, pitch clamped to the placement's tilt range. With a camera
     * model the y drag leans off the distance's resting pitch (the mockup's tilt), at the model's rates. Walking (and a
     * plain Flat) only turns.
     */
    orbitBy(dx: number, dy: number): void {
        if (this.kind !== 'orbit') return;
        this.stop();
        const m = this.model, [lo, hi] = this.tiltRange;
        this.leanFades = false; // the person's own lean stays
        if (m && !this.walking) this.lean = clamp(this.lean + dy * m.leanDegPerPx, m.lean[0], m.lean[1]);
        const pitch = this.walking ? this.orbit.pitch
            : m ? coupledPitch(m, this.orbit.distance, this.lean)
            : this.flatNow ? FLAT_PITCH : clamp(this.orbit.pitch + dy * ORBIT_DEG_PER_PX, lo, hi); // plain Flat: straight down
        this.orbit = { ...this.orbit, yaw: this.orbit.yaw - dx * (m?.turnDegPerPx ?? ORBIT_DEG_PER_PX), pitch };
        this.moved = true;
        this.changed();
    }

    /**
     * Moves the view along the GROUND by a screen delta in CSS px, the way a right-drag (or two fingers) carries the room: the
     * target slides along the camera's horizontal right and forward, clamped to the fitted content. Ground views pan.
     */
    groundPanBy(dx: number, dy: number): void {
        if (this.kind !== 'orbit') { this.panBy(dx, dy); return; }
        this.release();
        const o = this.orbit, k = 1 / Math.max(1e-6, this.pxPerWorld), yaw = (o.yaw * Math.PI) / 180;
        const c = Math.cos(yaw), s = Math.sin(yaw);
        const limit = (this.fitView?.radius ?? Infinity) * 1.1, h = this.orbitHome, e = this.groundExtent;
        this.orbit = { ...o,
            tx: clamp(o.tx - (dx * c + dy * s) * k, Math.min(h.tx - limit, e?.minX ?? Infinity), Math.max(h.tx + limit, e?.maxX ?? -Infinity)),
            tz: clamp(o.tz + (dx * s - dy * c) * k, Math.min(h.tz - limit, e?.minZ ?? Infinity), Math.max(h.tz + limit, e?.maxZ ?? -Infinity)) };
        this.moved = true; this.reframed = true;
        this.changed();
    }

    /** How far the content reaches on the ground, so `groundPanBy` can carry the view to all of it; null = the fitted content alone. */
    setGroundExtent(extent: GroundExtent | null): void { this.groundExtent = extent; }

    /** The view from straight above (the nav's Top): pitched nearly down and squared to the axes, tweened; the pitch stays in range. */
    topView(now: number, ms: number = TWEEN_MS): void {
        if (this.kind !== 'orbit') return;
        this.stop();
        const from = this.liveOrbit(), [, hi] = this.tiltRange;
        this.goOrbit(from, { ...from, yaw: 0, pitch: Math.min(hi, 83) }, now, ms);
        this.moved = true;
    }

    /**
     * Walk mode's third-person pose: the mockup's walking pitch ({@link WALK_PITCH}, inside the tilt range), a close distance,
     * the current yaw and target; tweened. The walker stands at the target from now until {@link endWalk}: the camera is
     * behind it, and a drag turns it (and the camera) without tilting.
     */
    walkView(now: number, ms: number = TWEEN_MS, distance: number = WALK_DISTANCE): void {
        if (this.kind !== 'orbit') return;
        this.release();
        const from = this.liveOrbit(), [lo, hi] = this.tiltRange;
        this.walking = true;
        this.goOrbit(from, { ...from, pitch: clamp(WALK_PITCH, lo, hi), distance }, now, ms);
        this.moved = true;
    }

    /** Leaves the third-person walk: the walker is gone, the drag and wheel work as before. */
    endWalk(): void {
        if (!this.walking) return;
        this.walking = false; this.walkerMoving = false;
        this.changed();
    }

    /**
     * Keeps the camera on a moving target (an agent, a figure): every frame the orbit closes the mockup's share of the gap
     * (`1 − 0.0015^dt`) to the target's point — and its heading, and the options' distance / pitch, when given. The target
     * is read each {@link tick}; null there ends the follow. Reduced motion (`motionMs` 0) snaps. A pan, slide, Fit, flight
     * or new placement lets go; a turn and a zoom do not. `follow(null)` stops.
     */
    follow(target: FollowTarget | null, options: FollowOptions = {}): void {
        this.followTarget = target;
        this.followOpts = options;
        this.lastFollowAt = 0;
        if (target) { this.stop(); this.moved = true; this.reframed = true; }
        this.changed();
    }

    /** Centres the view on ground point (x, z) at the current zoom / distance (a focused off-screen proxy, B5). */
    centreOn(x: number, z: number): void {
        this.zoomRequested = false;
        this.release();
        if (this.kind === 'orbit') this.orbit = { ...this.orbit, tx: x, tz: z };
        else this.view = { ...this.view, cx: x, cz: z };
        this.moved = true; this.reframed = true;
        this.changed();
    }

    /**
     * The 3D / Flat switch on an orbit view (PRD 43 C4): flat pitches straight down (tweened), 3D returns to the placement's
     * pitch. With a camera model Flat is the mockup's: fly out to the model's `flat` distance (the pitch follows to top-down),
     * and 3D flies back in to `solid`.
     */
    setFlat(flat: boolean, now: number, ms: number = TWEEN_MS): void {
        if (flat === this.flatNow) return;
        this.flatNow = flat;
        if (this.kind !== 'orbit') return;
        this.stop();
        if (this.model && !this.walking) {
            const distance = flat ? this.model.flat : this.model.solid;
            this.orbitHome = { ...this.orbitHome, distance, pitch: coupledPitch(this.model, distance, 0) };
            this.flyOrbit(distance, undefined, now, ms);
            return;
        }
        const from = this.liveOrbit();
        this.orbitHome = { ...this.orbitHome, pitch: flat ? FLAT_PITCH : this.restingPitch };
        this.goOrbit(from, { ...from, pitch: this.orbitHome.pitch }, now, ms);
    }

    setDepth(depth: number): void {
        const d = Math.min(1, Math.max(0, depth));
        if (d === this.depthNow) return;
        this.depthNow = d;
        this.changed();
    }

    /**
     * Advances the camera tween and the follow; true while another frame is needed. With a camera model every tween eases
     * the mockup's way (fast off the mark, settling: {@link flyEase}); otherwise the shared cubic.
     */
    tick(now: number): boolean {
        const following = this.followTick(now);
        if (!this.tween.active) return following;
        const eased = this.tween.at(now);
        const t = this.model ? flyEase(this.tween.linear, this.spanMs / 1000) : eased;
        this.depthT = t;
        if (this.blend) {
            this.orbit = blendOrbit(this.blend.from, this.blend.to, t, this.blend.out); // one object per flight, not per frame
            if (!this.tween.active) this.blend = null; // landed: a ground destination is orthographic again
            return this.tween.active || following;
        }
        const a = this.from, b = this.target;
        this.view = { cx: lerp(a.cx, b.cx, t), cz: lerp(a.cz, b.cz, t), zoom: a.zoom * Math.pow(b.zoom / a.zoom, t) };
        return this.tween.active || following;
    }

    /** One frame of {@link follow}: true while the camera has not yet caught the target. */
    private followTick(now: number): boolean {
        const get = this.followTarget;
        if (!get) return false;
        const pose = get();
        if (!pose) { this.followTarget = null; return false; }
        const dt = this.lastFollowAt ? (now - this.lastFollowAt) / 1000 : 1 / 60;
        this.lastFollowAt = now;
        const k = this.motionMs <= 0 ? 1 : approach(dt);
        if (this.kind !== 'orbit') {
            this.view = { ...this.view, cx: lerp(this.view.cx, pose.x, k), cz: lerp(this.view.cz, pose.z, k) };
            return Math.hypot(this.view.cx - pose.x, this.view.cz - pose.z) * this.view.zoom > 0.5;
        }
        this.orbit = followStep(this.orbit, pose, this.followOpts, k);
        return !followSettled(this.orbit, pose, this.followOpts);
    }
}
