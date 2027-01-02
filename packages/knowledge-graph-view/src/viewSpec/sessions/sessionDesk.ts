/**
 * THE ONE PLACE THAT SAYS WHAT IS BEING DONE TO A SESSION NOW. The list, the header, the ground and the Build bar all start a task
 * here; the panel and the ground draw the one under way. The host keeps one for the page (`SessionManagement.desk`), so a task and the
 * steps that can be taken back outlive a walk from one session to another.
 *
 * The outline that follows the pointer (`aim`) has its own listeners: a pointer move repaints the ground and commits no render.
 */

import { useCallback, useSyncExternalStore } from 'react';
import type { PlacedSessionArea, SessionArea, SessionAreaRect } from '@builderforce/creation-canvas-contract';
import type { GroundRefusal } from '../../stage/world/sessions/sessionGround';
import type { DecorGround } from '../build/worldBuild';
import type { SessionFailure, SessionOutcome } from './sessionManagement';
import type { GroundReason } from './sessionWords';
import type { WorldSessions } from './worldSessions';

/** The parts of a session's details. */
export type SessionSection = 'objects' | 'rename' | 'takeOff' | 'delete';

export type SessionTask =
    /** A new session gets its name and colour. */
    | { kind: 'name' }
    | { kind: 'details'; id: string; section: SessionSection }
    /** Its agents are asked for: the shell enters it and shows them (`useSessionDetails.tsx`). */
    | { kind: 'agents'; id: string }
    /** A named session looks for its place. */
    | { kind: 'place'; title: string; hue: number }
    | { kind: 'move'; id: string }
    /** `fresh`: it was placed just now, and Done opens its chat. */
    | { kind: 'resize'; id: string; fresh?: boolean }
    /** Which one to merge with. */
    | { kind: 'pickMerge'; id: string }
    /** `keep`: whose name and colour the merged session has. */
    | { kind: 'merge'; ids: readonly [string, string]; keep: string };

/** The tasks that are done on the ground; the others, and the two merge ones too, are done in the panel. */
const ON_GROUND: ReadonlySet<SessionTask['kind']> = new Set(['place', 'move', 'resize']);
export type GroundTask = Extract<SessionTask, { kind: 'place' | 'move' | 'resize' }>;
export const isGroundTask = (task: SessionTask | null): task is GroundTask => task !== null && ON_GROUND.has(task.kind);

/** Something done that can be taken back while the World is open. */
export type SessionStep =
    | { kind: 'moved' | 'resized' | 'takenOff'; id: string; title: string; before: SessionArea | null }
    /** Only what was changed: the name it had (null: nobody had named it), and the area whose colour it had. */
    | { kind: 'edited'; id: string; title: string; name?: string | null; before?: SessionArea | null }
    | { kind: 'merged'; id: string; title: string; mergeId: string }
    | { kind: 'archived' | 'deleted'; id: string; title: string }
    /**
     * The whole World was arranged like the file `title`, of which no session's id says anything. The host takes it back (`back`), and may
     * be asked again. `boardStep`: the step of the board it ended on, whatever the board did while the rest was written.
     */
    | { kind: 'arranged'; id: string; title: string; boardStep?: number; back(sessions: Pick<WorldSessions, 'setArea'>): Promise<SessionOutcome> };

/** Whether this session left the World by something that is done and not taken back: whoever is in it has to go elsewhere. */
export const isSessionGone = (steps: readonly SessionStep[], id: string | undefined): boolean =>
    steps.some((step) => (step.kind === 'archived' || step.kind === 'deleted') && step.id === id);

export type SessionProblem =
    | { code: 'ground'; why: GroundReason }
    | { code: 'noRoom' }
    | { code: SessionFailure };

/** Where the session in hand would stand. */
export interface SessionAim {
    area: SessionAreaRect;
    /** Why it may not stand there. */
    refusal: GroundRefusal | null;
    /** Why what people put on its ground may not come along to there, in the person's words (`decorAlong.ts`). */
    along?: string | null;
    /** What a resize ran into. */
    stoppedBy?: GroundRefusal | null;
}

export interface DeskState {
    task: SessionTask | null;
    /** The host is writing. */
    busy: boolean;
    problem: SessionProblem | null;
    /** The last one is the first to be taken back. */
    steps: readonly SessionStep[];
    /** The last step is told over the stage, until the person puts that away; the list still offers to take it back. */
    told: boolean;
    /** A 3D ground is drawn, so a place is pointed at there. Without one the panel asks for it in numbers. */
    ground: boolean;
}

const NOTHING: DeskState = { task: null, busy: false, problem: null, steps: [], told: false, ground: false };
/** More than anybody takes back one by one. */
const MOST_STEPS = 30;

export class SessionDesk {
    private now: DeskState = NOTHING;
    private grounds = 0;
    private worlds = 0;
    private readonly listeners = new Set<() => void>();
    private readonly aimListeners = new Set<() => void>();
    private aimed: SessionAim | null = null;
    private readonly takenBack = new WeakSet<SessionStep>();
    /** What people put on the ground, which goes along with a session that is moved. Set by the host; null ⇒ this person may not move it, and it stays. */
    decorations: DecorGround | null = null;

    get state(): DeskState { return this.now; }
    get aim(): SessionAim | null { return this.aimed; }

    readonly subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };

    readonly subscribeAim = (listener: () => void): (() => void) => {
        this.aimListeners.add(listener);
        return () => { this.aimListeners.delete(listener); };
    };

    /** Begins a task in place of the one under way. While the host writes, nothing else begins. */
    start(task: SessionTask): void {
        if (this.now.busy) return;
        this.point(null);
        this.set({ task, problem: null });
    }

    stop(): void {
        this.point(null);
        if (this.now.task || this.now.problem) this.set({ task: null, problem: null });
    }

    point(aim: SessionAim | null): void {
        if (aim === this.aimed) return;
        this.aimed = aim;
        for (const listener of this.aimListeners) listener();
    }

    report(problem: SessionProblem | null): void { if (problem !== this.now.problem) this.set({ problem }); }

    did(step: SessionStep): void { this.set({ steps: [...this.now.steps, step].slice(-MOST_STEPS), told: true }); }

    /** The step is taken back. The one before it is not told again. */
    undone(step: SessionStep): void {
        this.takenBack.add(step);
        this.set({ steps: this.now.steps.filter((one) => one !== step), told: false });
    }

    /** Whether the step was taken back. One that is only too old to be in `steps` was not. */
    isTakenBack(step: SessionStep): boolean { return this.takenBack.has(step); }

    hush(): void { this.set({ told: false, problem: null }); }

    /** One write at a time; a second one asked for meanwhile is not done and answers null. */
    async write<Result>(act: () => Promise<Result>): Promise<Result | null> {
        if (this.now.busy) return null;
        this.set({ busy: true, problem: null });
        try { return await act(); } finally { this.set({ busy: false }); }
    }

    /** A 3D ground that shows the tasks; returns its going. */
    readonly showGround = (): (() => void) => {
        this.grounds += 1;
        this.set({ ground: true });
        return () => { this.grounds -= 1; this.set({ ground: this.grounds > 0 }); };
    };

    /**
     * A World that shows the tasks. When the last one goes, what was only begun is put away: nobody comes back to half a question.
     * Asked-for agents stay asked for, since the way to them leads through another session's World.
     */
    readonly join = (): (() => void) => {
        this.worlds += 1;
        return () => {
            this.worlds -= 1;
            queueMicrotask(() => { if (this.worlds === 0 && this.now.task?.kind !== 'agents') this.stop(); });
        };
    };

    private set(patch: Partial<DeskState>): void {
        this.now = { ...this.now, ...patch };
        for (const listener of this.listeners) listener();
    }
}

const NO_DESK = (): (() => void) => () => undefined;

/** What is being done now, and a render when it changes. Without a desk nothing ever is. */
export function useDeskState(desk: SessionDesk | undefined): DeskState {
    const read = useCallback(() => desk?.state ?? NOTHING, [desk]);
    return useSyncExternalStore(desk?.subscribe ?? NO_DESK, read, read);
}

/** The outline as it is now, for what is not drawn on the ground (the numbers). */
export function useDeskAim(desk: SessionDesk): SessionAim | null {
    const read = useCallback(() => desk.aim, [desk]);
    return useSyncExternalStore(desk.subscribeAim, read, read);
}

/** A session's colour and ground as a stored area. */
export const areaWith = ({ x, y, w, h }: SessionAreaRect, hue: number): PlacedSessionArea => ({ x, y, w, h, hue });
