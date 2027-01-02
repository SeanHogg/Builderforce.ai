/**
 * Being inside an object. The shell calls this once: it keeps where a person is, and hands back the shell's own pieces: the crumbs
 * that carry on from the code's, the panel, the drawing and the step out. Every kind of object goes through it; what an object is
 * made of is the host's {@link InteriorSource}.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import type { ObjectViewModel } from '../objectViewModel';
import type { RigChrome, SceneChrome } from '../worldGraph';
import type { HeadingStore } from '../worldHeading';
import { InteriorPanel, interiorReadings, type InteriorActions } from './InteriorPanel';
import { frameOfPart, joinScene, levelOf, pathToPart, stepOfNode, subjectOfStep, type InteriorFrame, type InteriorLevel } from './interiorLevel';
import type { InteriorDoor, InteriorSource } from './interiorSource';
import { interiorReducer, OUTSIDE, type InteriorTab } from './interiorState';
import { useInteriorLive } from './useInteriorLive';

/** How long Play stays on a step: long enough to read its line and what it opens. */
export const PLAY_STEP_MS = 1_800;

/** What the drawing shows and reports back (`stage/interior/InteriorStage`). */
export interface InteriorScene {
    level: InteriorLevel;
    source: InteriorSource;
    tab: InteriorTab;
    chosen: string | null;
    step: number | null;
    choose(partId: string | null): void;
    enterPart(partId: string): void;
    /** A node of the flow was picked, or gone into. */
    pickNode(nodeId: string): void;
    enterNode(nodeId: string): void;
    clear(): void;
    leave(): void;
    publishRig(rig: RigChrome | null): void;
}

export interface WorldInterior {
    door: InteriorDoor | undefined;
    /** Null outside every object. */
    scene: InteriorScene | null;
    /** The panel; null outside, and while the host's own panel is in front of it. */
    view: ObjectViewModel | null;
    /** The camera that is being looked through; null outside. */
    rig: RigChrome | null;
    crumbs(outer: SceneChrome | null): SceneChrome | null;
    /** Esc: back from the host's panel, then lets go of what is chosen, then goes out one step. Undefined outside. */
    leave: (() => void) | undefined;
    /** The host's panel was asked for (a place opened from the search, a part's own editor). */
    yieldPanel(): void;
    /** The shell's way to open a place, set once it has one. */
    opener: { current: (placeId: string) => void };
}

export interface WorldInteriorInputs {
    source: InteriorSource | undefined;
    copy: AgentWorldCopy;
    /** The host's own panel is open. */
    hostOpen: boolean;
    heading: HeadingStore;
}

export function useWorldInterior({ source, copy, hostOpen, heading }: WorldInteriorInputs): WorldInterior {
    const [state, act] = useReducer(interiorReducer, OUTSIDE);
    const [rig, publishRig] = useState<RigChrome | null>(null);
    const opener = useRef<(placeId: string) => void>(() => undefined);
    const here = state.frames.at(-1)?.placeId ?? null;
    const { liveOf, reload } = useInteriorLive(source, here);
    // Each step a person went through, as far as it still exists: an object deleted from under them leaves them outside it.
    const levels = useMemo(() => {
        const found: InteriorLevel[] = [];
        for (const frame of source ? state.frames : []) {
            const level = levelOf(frame, source!.read(frame.placeId, liveOf(frame.placeId).readings), source!);
            if (!level) break;
            found.push(level);
        }
        return found;
    }, [source, state.frames, liveOf]);
    const depth = levels.length;
    const level = levels.at(-1) ?? null;
    useEffect(() => { if (depth < state.frames.length) act({ type: 'climb', frames: depth }); }, [depth, state.frames.length]);

    // The compass is the shell's one: it turns with the inside's camera, and faces the World's way again afterwards.
    const faced = useRef<number | null>(null);
    const inside = depth > 0;
    useEffect(() => {
        if (inside || faced.current === null) return;
        heading.set(faced.current);
        faced.current = null;
    }, [inside, heading]);
    const go = useCallback((frame: InteriorFrame) => {
        faced.current ??= heading.get() ?? 0;
        act({ type: 'enter', from: depth, frame });
    }, [heading, depth]);

    // The host's panel is in front only while there is one: closing it brings this one back.
    useEffect(() => { if (!hostOpen) act({ type: 'yield', on: false }); }, [hostOpen]);
    const yieldPanel = useCallback(() => act({ type: 'yield', on: true }), []);

    const diagram = level?.diagram;
    const steps = diagram?.edges.length ?? 0;
    const stepTo = useCallback((step: number | null) =>
        act({ type: 'step', step, partId: diagram && step !== null ? subjectOfStep(diagram, step)?.partId ?? null : null }), [diagram]);
    useEffect(() => {
        if (!state.playing) return undefined;
        const last = state.step !== null && state.step >= steps - 1;
        const timer = setTimeout(() => { if (last) act({ type: 'play', on: false }); else stepTo((state.step ?? -1) + 1); }, PLAY_STEP_MS);
        return () => clearTimeout(timer);
    }, [state.playing, state.step, steps, stepTo]);

    const actions = useMemo<InteriorActions | null>(() => {
        if (!level || !source) return null;
        const enterPlace = (placeId: string | null) => { if (placeId && source.can(placeId)) go({ placeId, path: [] }); };
        return {
            tab: (tab) => act({ type: 'tab', tab }),
            choose: (partId) => act({ type: 'choose', partId }),
            reveal: (partId) => act({ type: 'reveal', from: depth, partId, holders: pathToPart(level.allParts, partId)?.slice(0, -1) ?? [] }),
            step: stepTo,
            play: (on) => {
                if (on && (state.step === null || state.step >= steps - 1)) stepTo(0);
                act({ type: 'play', on });
            },
            enterPart: (partId) => { const frame = frameOfPart(level, partId, source); if (frame) go(frame); },
            enterObject: (objectId) => enterPlace(source.placeOf(objectId)),
            canEnterObject: (objectId) => { const place = source.placeOf(objectId); return place !== null && place !== level.frame.placeId && source.can(place); },
            openObject: (objectId) => {
                const place = objectId === undefined ? level.frame.placeId : source.placeOf(objectId);
                if (place === null) return;
                yieldPanel();
                opener.current(place);
            },
            recheck: reload,
        };
    }, [level, source, depth, go, stepTo, steps, state.step, yieldPanel, reload]);

    const clear = useCallback(() => act({ type: 'step', step: null, partId: null }), []);
    const holding = state.chosen !== null || state.step !== null;
    const behind = state.yielded && hostOpen;
    const leave = useCallback(() => {
        if (behind) act({ type: 'yield', on: false }); else if (holding) clear(); else act({ type: 'climb', frames: depth - 1 });
    }, [behind, holding, clear, depth]);
    const scene = useMemo<InteriorScene | null>(() => (!level || !actions || !source ? null : {
        level, source, tab: state.tab, chosen: state.chosen, step: state.step,
        choose: actions.choose, enterPart: actions.enterPart,
        pickNode: (id) => { const step = stepOfNode(level.diagram, id); if (step !== null) actions.step(step); },
        enterNode: (id) => {
            const node = level.diagram.nodes.find((entry) => entry.id === id);
            if (node?.objectId) actions.enterObject(node.objectId); else if (node?.partId) actions.enterPart(node.partId);
        },
        clear, leave, publishRig,
    }), [level, actions, source, state.tab, state.chosen, state.step, clear, leave]);

    const can = source?.can;
    const door = useMemo<InteriorDoor | undefined>(() => (can ? { can: (id) => can(id), enter: (placeId) => go({ placeId, path: [] }) } : undefined), [can, go]);

    return {
        door, scene, rig: inside ? rig : null, opener, yieldPanel, leave: inside ? leave : undefined,
        view: !level || !source || !actions || behind ? null : {
            title: level.name, chromeless: true, running: false, ...(source.themeClass ? { themeClass: source.themeClass } : {}),
            onClose: () => act({ type: 'climb', frames: 0 }),
            readings: interiorReadings(copy, state.tab, actions),
            body: <InteriorPanel copy={copy} source={source} level={level} tab={state.tab} chosen={state.chosen}
                step={state.step} playing={state.playing} live={liveOf(level.frame.placeId).state} actions={actions} />,
        },
        crumbs: (outer) => (inside ? joinScene(outer, copy.home, levels.map(({ name }) => name), (frames) => act({ type: 'climb', frames })) : outer),
    };
}
