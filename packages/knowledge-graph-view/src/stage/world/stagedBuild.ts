/**
 * Takes a stage's World through its steps (`buildSteps.ts`), asked by the stage at every frame. Only the scene's first frame is held,
 * until what it shows is there and its shaders are ready. A later step is put into the scene hidden while the stage goes on drawing,
 * and is shown once its shaders are ready. The next one starts when the page is idle, after a frame that had this one's layers in it.
 *
 * Another World on a page that has shown one (a project's city in the place of the empty lot) goes through the same steps behind its
 * held first frame, so its towns do not go and come back: it is there as a whole, built in as many tasks.
 */

import { scheduleIdle } from '../../idle';
import { ShaderWarmup, WARMUP_MOST_MS, type Shaders } from '../shaderWarmup';
import { GROUND_STEP, NOTHING_BUILT, WHOLE_BUILT, WHOLE_WORLD, type Built } from './buildSteps';

export interface BuildPorts<M = unknown> {
    /** The shaders of one step's layers, or of the whole scene. */
    shaders(of: number | 'scene'): Shaders<M>;
    /** Asks for a frame. */
    invalidate(): void;
    /** The World is to be built so far now: answered with `stands` once it is. */
    changed(built: Built): void;
    /** Whether the last frame had everything in it. Told when that changes. */
    whole(yes: boolean): void;
    failed(error: Error): void;
}

/** This page has shown a World, or a part of one. */
let seen = false;

export class StagedBuild {
    private readonly warmup = new ShaderWarmup();
    private state = NOTHING_BUILT;
    private world = false;
    private steps = false;
    /** What the layers in the scene were drawn up for; null while there are none. */
    private standing: Built | null = null;
    private painted = false;
    private overdue = false;
    private toldWhole = false;
    private hold: ReturnType<typeof setTimeout> | undefined;
    private next: (() => void) | null = null;

    constructor(private readonly ports: BuildPorts) {}

    /** `world`: the stage shows a World. `steps`: building it in steps is worth a frame for each. */
    show(world: boolean, steps: boolean): void {
        if (world === this.world && steps === this.steps) return;
        this.world = world;
        this.steps = steps;
        this.rest();
        this.ports.invalidate();
    }

    /** The World's layers are in the scene, as `built` says. Null: they left it. */
    stands(built: Built | null): void {
        this.standing = built;
        if (built) this.ports.invalidate();
    }

    /** Asked at the start of a frame. A no holds it; another is asked for when that ends. */
    mayDraw(): boolean {
        if (!this.painted && !this.overdue) this.hold ??= setTimeout(() => { this.overdue = true; this.ports.invalidate(); }, WARMUP_MOST_MS);
        const at = this.at, hidden = at.shown < at.mounted;
        if (this.isThere(at) && (hidden || !this.painted)) {
            // The first time everything in the scene is new; after that only the hidden step is.
            const first = !this.painted && (at === WHOLE_BUILT || at.mounted === GROUND_STEP), of = first ? 'scene' : at.mounted;
            const ready = this.warmup.ready(at.mounted, this.ports.shaders(of), this.ports.invalidate, this.ports.failed);
            if (ready && !hidden) return true;
            if (ready) this.ready(at);
        }
        return this.painted || this.overdue;
    }

    /** Told after each frame that was drawn. */
    drawn(): void {
        this.painted = true;
        clearTimeout(this.hold);
        const at = this.at, there = this.isThere(at);
        if (this.world && there && at.shown === at.mounted) {
            seen = true;
            if (at.mounted < WHOLE_WORLD) this.mountNext(at);
        }
        const whole = there && at.shown === WHOLE_WORLD;
        if (whole === this.toldWhole) return;
        this.toldWhole = whole;
        this.ports.whole(whole);
    }

    /** Stops everything under way. A stage that is mounted again goes on from the step it was at. */
    dispose(): void {
        clearTimeout(this.hold);
        this.hold = undefined;
        this.rest();
    }

    private get at(): Built { return this.world && this.steps ? this.state : WHOLE_BUILT; }

    private isThere(at: Built): boolean { return !this.world || this.standing === at; }

    /** The hidden step's shaders are ready. */
    private ready(at: Built): void {
        if (seen && !this.painted && !this.overdue && at.mounted < WHOLE_WORLD) this.mountNext(at);
        else this.set({ mounted: at.mounted, shown: at.mounted });
    }

    /** Never in the frame that asks for it. */
    private mountNext({ mounted, shown }: Built): void {
        this.next ??= scheduleIdle(() => {
            this.next = null;
            this.set({ mounted: mounted + 1, shown });
        });
    }

    private set(built: Built): void {
        this.state = built;
        this.ports.changed(built);
    }

    private rest(): void {
        this.next?.();
        this.next = null;
        this.warmup.dispose();
    }
}
