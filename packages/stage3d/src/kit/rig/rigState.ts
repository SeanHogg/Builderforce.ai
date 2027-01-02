/**
 * The camera rig's state and its read side (`RigController` in `rig.ts` adds the moves): the ground and orbit views, the
 * tween, the camera model, the follow and the walker, and everything the frame loop, picking and the stage bus read off
 * them — the projection, the pose, px per world and the extrude. One scratch object per read in a frame loop.
 */

import { RESTING_DEPTH } from '../depth';
import { Tween, TWEEN_MS } from '../tween';
import type { Projector, ScreenFrame } from '../pick';
import { orbitDistanceFor, orbitPxPerWorld, projectGround, projectOrbit, type GroundView, type OrbitPose } from '../projection';
import type { OrbitView } from '../types';
import { fillPose, type OrbitState, type RigPose, type RigView } from './rigPose';
import { DEFAULT_FOV, groundProjector, lerp, orbitDepthAt, orbitProjector, WHEEL_ZOOM, type CameraModel, type FollowOptions, type FollowPose } from './rigMath';

/** What a followed target reports each frame; null = it is gone, and the follow ends. */
export type FollowTarget = () => FollowPose | null;
/** Where the third-person walker stands (the orbit target) and which way it faces (the camera's heading, degrees). */
export interface WalkerPose { x: number; z: number; heading: number; moving: boolean }

/** The pointers pressed on the stage that the camera is following. */
export interface RigPointers {
    readonly size: number;
    /** Whether a pointer besides this one is held: this one's press is then part of a pinch, never a click. */
    holdsOther(pointerId: number): boolean;
    /** Takes over a pointer whose press was kept from the camera, where its last event `e` left it: the first finger of a pinch. */
    adopt(e: Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY' | 'pointerType'>): void;
}

/** A rectangle of ground, world units. */
export interface GroundExtent { minX: number; maxX: number; minZ: number; maxZ: number }

export abstract class RigState {
    protected distanceBounds?: readonly [number, number];
    /** Where the content reaches beyond the fitted view (`setGroundExtent`): a ground pan may go that far. */
    protected groundExtent: GroundExtent | null = null;
    protected orbitTiltBounds?: [number, number];
    /** The placement's camera behaviour (zoom drives tilt, the mockup's limits and flight ease); null = the plain orbit. */
    protected model: CameraModel | null = null;
    /** A drag's lean off the model's resting pitch (degrees); a flight or a fit puts it back to 0. */
    protected lean = 0;
    /** The lean is a flight's (`flyOver`), not a drag's: it goes as the person zooms in. */
    protected leanFades = false;
    protected followTarget: FollowTarget | null = null;
    protected followOpts: FollowOptions = {};
    protected lastFollowAt = 0;
    protected walking = false;
    /** Set by `bindGestures` for as long as the rig's gestures are bound. */
    pointers: RigPointers | null = null;
    /** Set by the walk loop while a movement key is held (the walker's figure animates its stride). */
    walkerMoving = false;
    /** The running tween's length (ms): the model's flight ease is a function of it. */
    protected spanMs = TWEEN_MS;
    protected view: RigView = { cx: 0, cz: 0, zoom: 1 };
    protected home: RigView = { cx: 0, cz: 0, zoom: 1 };
    protected from: RigView = this.view;
    /** Where the running ground tween lands: the home (a fit) or a `flyTo` target. */
    protected target: RigView = this.view;
    /** The screen point the last zoom was about (the semantic zoom's focus); null = the box centre. */
    focusPoint: readonly [number, number] | null = null;
    /** Only a zoom gesture or explicit zoom flight may change semantic levels. */
    protected zoomRequested = false;
    protected readonly tween = new Tween();
    /** Ground views rest tilted on first paint (no tween from flat); the depth control still spans 0..1. */
    protected depthNow = RESTING_DEPTH;
    protected tiltRange: readonly [number, number] = [0, 0];
    /** The orbit's flat state, and the pitch 3D returns to (the placement's, within its tilt range). */
    protected flatNow = false;
    protected restingPitch = 45;
    protected moved = false;
    /** The person zoomed or panned (a dolly, slide, ground pan or centring; a turn does not): a resize keeps their framing. */
    protected reframed = false;
    private listeners = new Set<() => void>();
    /** Which kind of view is current (or being tweened TO). */
    protected kind: 'ground' | 'orbit' = 'ground';
    protected orbit: OrbitState = { tx: 0, ty: 0, tz: 0, yaw: 0, pitch: 45, distance: 1000, fov: DEFAULT_FOV };
    protected orbitHome: OrbitState = this.orbit;
    /** A tween in orbit space (orbit → orbit, or across the kinds): from, to, and the one orbit each frame is written into. */
    protected blend: { from: OrbitState; to: OrbitState; out: OrbitState } | null = null;
    /** Fit-to-content (`OrbitView.radius`): the radius the orbit must keep in frame; the distance follows the box's aspect. */
    protected fitView: OrbitView | undefined;
    /** The extrude multiplier Flat collapses an orbit to (`OrbitView.flatDepth`); undefined = heights stay full. */
    protected flatDepth: number | undefined;
    /** The extrude multiplier a re-home tween starts from, and the tween's eased progress. */
    protected depthFrom = 0;
    protected depthT = 1;
    /** How long a resize re-fit and a view change take (the stage sets 0 under reduced motion). */
    motionMs = TWEEN_MS;
    width = 0;
    height = 0;

    /** Called on every change (a frame is needed). */
    subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
    protected changed(): void { for (const fn of this.listeners) fn(); }

    get canChangeZoomLevel(): boolean { return this.zoomRequested; }
    get current(): Readonly<RigView> { return this.view; }
    get currentOrbit(): Readonly<OrbitState> { return this.orbit; }
    /** Where the orbit comes to rest: the landing of the flight that runs, else where it is. */
    get resting(): Readonly<OrbitState> { return this.blend?.to ?? this.orbit; }
    get depth(): number { return this.depthNow; }
    get tweening(): boolean { return this.tween.active; }
    get userMoved(): boolean { return this.moved; }
    /** True for an orbit placement: drags rotate, the wheel dollies. */
    get orbiting(): boolean { return this.kind === 'orbit'; }
    /** The orbit's heading in degrees (0 faces north); a ground view never turns. */
    get yaw(): number { return this.kind === 'orbit' ? this.orbit.yaw : 0; }
    /** The orbit's camera distance now (world units): the zoom slider's input. */
    get distance(): number { return this.orbit.distance; }
    get cameraModel(): CameraModel | null { return this.model; }
    /** The wheel's zoom rate: the model's, else {@link WHEEL_ZOOM}. */
    get wheelRate(): number { return this.model?.wheelRate ?? WHEEL_ZOOM; }
    get following(): boolean { return this.followTarget !== null; }
    /** The orbit's Flat switch (see `RigController.setFlat`). */
    get flat(): boolean { return this.flatNow; }
    /** The third-person walker's pose (WP-E draws "your" figure here, facing the camera's heading); null when not walking. */
    get walker(): WalkerPose | null {
        return this.walking && this.kind === 'orbit' ? { x: this.orbit.tx, z: this.orbit.tz, heading: this.orbit.yaw, moving: this.walkerMoving } : null;
    }
    /** The projection to draw with NOW: perspective for orbit and for any orbit-space tween. */
    get projection(): RigPose['projection'] { return this.kind === 'orbit' || this.blend ? 'perspective' : 'orthographic'; }
    /** The marks' extrude multiplier: the depth control on the ground, full in orbit (the 3D scene stands up). */
    get depthUniform(): number {
        const target = this.kind === 'orbit' ? this.orbitDepth() : this.depthNow;
        // Across a re-home (Map ↔ 3D) the extrude follows the camera tween instead of snapping.
        return this.tween.active && this.depthT < 1 ? lerp(this.depthFrom, target, this.depthT) : target;
    }
    /**
     * An orbit's extrude: the camera model's (heights sink as the view goes flat), else full or — when the placement names
     * a `flatDepth` — collapsing toward it as the pitch comes down to Flat.
     */
    private orbitDepth(): number {
        return this.model?.extrudeAt ? this.model.extrudeAt(this.orbit.pitch) : orbitDepthAt(this.orbit.pitch, this.restingPitch, this.flatDepth);
    }
    /** The tilt in degrees at the current depth (ground view). */
    get tilt(): number { return this.kind === 'orbit' ? 0 : lerp(this.tiltRange[0], this.tiltRange[1], this.depthNow); }
    /** CSS px per world unit at the view's centre. */
    get pxPerWorld(): number { return this.projection === 'perspective' ? orbitPxPerWorld(this.orbitPose()) : this.view.zoom; }

    /** The settled frame picking and the proxies use (top-down; tilt is applied by `project`). */
    frame(): ScreenFrame { return { zoom: this.view.zoom, cx: this.view.cx, cz: this.view.cz, width: this.width, height: this.height }; }

    /** The current ground view as the shared projection's input (`projection.ts`); ONE scratch object, rewritten per call. */
    groundView(): Readonly<GroundView> {
        const g = this.scratchView, v = this.view;
        g.cx = v.cx; g.cz = v.cz; g.zoom = v.zoom; g.tilt = this.tilt; g.width = this.width; g.height = this.height;
        return g;
    }

    /** The current orbit view with the box size; ONE scratch object. */
    orbitPose(): Readonly<OrbitPose> { return Object.assign(this.scratchOrbit, this.orbit, { width: this.width, height: this.height }); }

    /** World → CSS px in the stage box, into `out` (no allocation): exactly the camera {@link pose} sets up. */
    projectInto = (x: number, y: number, z: number, out: { 0: number; 1: number }): void => {
        if (this.projection === 'perspective') { if (!projectOrbit(this.orbitPose(), x, y, z, out)) { out[0] = NaN; out[1] = NaN; } return; }
        projectGround(this.groundView(), x, y, z, out);
    };

    /** {@link projectInto} returning a fresh pair (tests, one-off reads; not for a frame loop). */
    project = (x: number, y: number, z: number): readonly [number, number] => {
        const out: [number, number] = [0, 0];
        this.projectInto(x, y, z, out);
        return out;
    };

    /** The rig's projection as the stage bus's {@link Projector} (the no-canvas path; the canvas taps the real camera). */
    projector(): Projector { return this.projection === 'perspective' ? orbitProjector(this.orbitPose()) : groundProjector(this.groundView()); }

    /**
     * The camera pose for the current view: projection, position, look-at target, up, zoom and fov. ONE scratch object,
     * rewritten per call (the frame loop reads it every frame).
     */
    pose(): Readonly<RigPose> {
        return fillPose(this.scratchPose, this.scratchFwd, this.projection === 'perspective' ? this.orbitPose() : null, this.view, this.tilt);
    }

    private readonly scratchView: GroundView = { cx: 0, cz: 0, zoom: 1, tilt: 0, width: 0, height: 0 };
    private readonly scratchOrbit: OrbitPose = { tx: 0, ty: 0, tz: 0, yaw: 0, pitch: 0, distance: 1, fov: DEFAULT_FOV, width: 0, height: 0 };
    private readonly scratchPose: RigPose = { projection: 'orthographic', position: [0, 0, 0], target: [0, 0, 0], up: [0, 0, -1], zoom: 1, fov: DEFAULT_FOV };
    private readonly scratchFwd = [0, 0, 0];

    /** A ground view's perspective twin: the same target and on-screen scale, looking down at 90° − tilt. */
    protected groundTwin(v: RigView, fov = DEFAULT_FOV): OrbitState {
        return { tx: v.cx, ty: 0, tz: v.cz, yaw: 0, pitch: 90 - this.tilt, distance: orbitDistanceFor(v.zoom, fov, Math.max(1, this.height)), fov };
    }

    /** Where the camera is now, as an orbit state (a ground view becomes its twin). */
    protected liveOrbit(fov?: number): OrbitState {
        return this.projection === 'perspective' ? { ...this.orbit } : this.groundTwin(this.view, fov ?? this.orbit.fov);
    }

    /** Lands a running tween where it was going. */
    protected stop(): void {
        if (!this.tween.active) return;
        this.tween.finish();
        if (this.blend) { this.orbit = this.blend.to; this.blend = null; } else this.view = this.target;
    }

    /** {@link stop}, and lets go of a follow: the person (or a flight) took the camera. */
    protected release(): void {
        this.stop();
        this.followTarget = null;
    }

    protected goOrbit(from: OrbitState, to: OrbitState, now: number, ms: number): void {
        if (ms <= 0) { this.tween.finish(); this.blend = null; this.orbit = to; }
        else { this.orbit = from; this.blend = { from, to, out: { ...from } }; this.spanMs = ms; this.tween.begin(now, ms); }
        this.changed();
    }

    protected go(to: RigView, now: number, ms: number): void {
        this.target = to;
        if (ms <= 0 || (this.view.zoom === to.zoom && this.view.cx === to.cx && this.view.cz === to.cz)) {
            this.tween.finish();
            this.view = to;
        } else {
            this.from = this.view;
            this.spanMs = ms;
            this.tween.begin(now, ms);
        }
        this.changed();
    }
}
