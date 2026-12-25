/**
 * The world's interaction grammar (fidelity inventory §6, WP-H): every interactive object shows how to use it. A world
 * layer (`worldLayers.ts`, scope `stage`) that gathers the targets (`targets.ts`) each frame and draws:
 *
 * - in 3D: the hover rim, the picked object's pulsing ground ring, the stage halos and, in Design, the gizmo;
 * - in its DOM root (`InteractionDom`): the handle badges, the tooltip, the action bar and the Design grips.
 *
 * It builds no picker and no selection of its own kind: marks are picked by the stage's own picker (`bus.pick`, the hover
 * slot) and selected through their a11y proxies (`markPort`); places through the shell's `openPlace`; agents through the
 * activity's `selectAgent`. The picked key is shared with the other layers (`worldSelection`). A touch long press (the
 * rig's `STAGE_LONG_PRESS`) picks what is under the finger and opens its bar. Camera: Follow hands the stage's rig
 * (`rigOf(bus)`) the agent's figure as a moving target (`rig.follow`), read each frame from the ONE walker-position source
 * (`figureMotion`), so the camera tracks the figure as it walks, not the stop it walks to.
 */

import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Plane, Raycaster, Vector2, Vector3, type Ray } from 'three';
import { STAGE_LONG_PRESS, rigOf, type StageLongPressDetail } from '@builderforce/stage3d/kit';
import { AGENT_WORLD_COPY_EN } from '../../viewSpec/agentWorldCopy';
import { WorldActivityContext } from '../../viewSpec/worldActivity';
import { WorldGraphContext } from '../../viewSpec/worldGraph';
import { WorldModeContext } from '../../viewSpec/worldMode';
import { WorkspaceSiteContext } from '../world/hq/siteContext';
import { StageBusContext, type StageBus } from '../anchor/stageBus';
import type { WorldLayerProps } from '../world/worldLayers';
import { AFFORD, routeOf, type ActionPorts, type Target } from './affordances';
import { DesignGizmo } from './DesignGrips';
import type { PickHow } from './Handles';
import { HoverRim, rimTarget } from './HoverRim';
import { InteractionDom } from './InteractionDom';
import { enterFloor, enterMark, selectMark, watchMarkSelection } from './markPort';
import { useOverlayRoot } from './overlayRoot';
import { screenOf } from './project';
import { SelectionRing } from './SelectionRing';
import { StageHalos } from './StageHalos';
import { agentTargets, anchorOf, centreOf, floorTargets, markTargets, pinToPlates, rosterKey, tagTargets } from './targets';
import { hoverTargetOn } from './hoverPick';
import { usePlaceAnchors } from '../world/placeAnchors';
import { frameBeside } from './frameBeside';
import { setWorldSelected, watchWorldSelected } from './worldSelection';
import { followTargetOf } from './followTarget';
import { figureWalkers } from '../agents/figureMotion';

/** Tagged groups are re-read this often (s): they move rarely, and a scene walk each frame would cost. */
const SCAN_S = 0.25;
/** A long press this close (px) to a badge's object picks it. */
const PRESS_PX = 40;
/** A press that moves further than this (px) before it lifts was a drag, not a click on an object. */
const CLICK_SLOP_PX = 5;
const NO_PLACES: readonly never[] = [];

export function InteractionLayer(props: WorldLayerProps) {
    const bus = useContext(StageBusContext);
    return bus ? <Interaction bus={bus} {...props} /> : null;
}

type Picked = { key: string; how: PickHow } | null;

function Interaction({ bus, colors, world, crowd, reducedMotion }: WorldLayerProps & { bus: StageBus }) {
    const site = useContext(WorkspaceSiteContext);
    const activity = useContext(WorldActivityContext);
    const graph = useContext(WorldGraphContext);
    const { mode } = useContext(WorldModeContext);
    const modeRef = useRef(mode);
    modeRef.current = mode;
    const copy = graph?.copy ?? AGENT_WORLD_COPY_EN;
    const { scene, camera, gl } = useThree();
    const host = gl.domElement.parentElement;
    const places = site?.places ?? NO_PLACES;

    const live = useRef<Target[]>([]);
    const [roster, setRoster] = useState<Target[]>([]);
    const [picked, setPicked] = useState<Picked>(null);
    const [over, setOver] = useState<string | null>(null);
    const [focus, setFocus] = useState<string | null>(null);
    const [markHover, setMarkHover] = useState<string | null>(null);
    const [objectHover, setObjectHover] = useState<string | null>(null);
    // Each place's name-plate anchor: its badge pins there (`pinToPlates`).
    const plates = usePlaceAnchors();
    const platesRef = useRef(plates);
    platesRef.current = plates;
    const [following, setFollowing] = useState<string | null>(null);
    const pointer = useRef<{ x: number; y: number } | null>(null);
    const scan = useRef({ at: -Infinity, tags: [] as Target[] });
    const marks = useRef({ placement: null as unknown, extrude: -1, floors: false, list: [] as Target[] });
    const signature = useRef('');
    const walkers = useMemo(() => figureWalkers(bus), [bus]);
    const crowdRef = useRef(crowd);
    crowdRef.current = crowd;
    // The opened object still to frame beside the panel, and the panel's share of the stage (the shell's, read when framing).
    const framing = useRef<string | null>(null);
    const shareOf = useRef(graph?.panelShare);
    shareOf.current = graph?.panelShare;

    // The targets, every frame: marks when the placement or the depth changes, tags every SCAN_S, agents as they walk.
    useFrame(({ clock }) => {
        const now = clock.elapsedTime, extrude = bus.extrudeScale();
        const floors = !!bus.selectFloor;
        if (marks.current.placement !== bus.placement || marks.current.extrude !== extrude || marks.current.floors !== floors) {
            const rooms = markTargets(bus.placement, extrude);
            // Inside a building, each other floor is an elevator stop (only while the drill can take you there).
            const stops = floors ? floorTargets(bus.placement, rooms, (key) => bus.slotOf(key)) : [];
            marks.current = { placement: bus.placement, extrude, floors, list: [...rooms, ...stops] };
        }
        if (now - scan.current.at >= SCAN_S) scan.current = { at: now, tags: pinToPlates(tagTargets(scene, places), platesRef.current) };
        const next = [...marks.current.list, ...scan.current.tags, ...agentTargets(crowd, activity, (key) => bus.slotOf(key), (id) => walkers.get(id))];
        live.current = next;
        if (framing.current && frameOpened(bus, next, framing.current, shareOf.current?.() ?? 0)) framing.current = null;
        const sig = rosterKey(next);
        if (sig !== signature.current) { signature.current = sig; setRoster(next); }
        // The rig lets go of a follow on a pan, Fit or flight, or when the figure is gone: the chip reads Follow again.
        if (following && !rigOf(bus)?.following) setFollowing(null);
    });

    // Follow: the rig tracks the figure; a new follow or none releases the last. Before the next frame, so the frame's
    // check above never sees a follow that is not handed to the rig yet.
    useLayoutEffect(() => {
        const rig = rigOf(bus);
        if (!rig || !following) return undefined;
        rig.follow(followTargetOf(bus, following, () => crowdRef.current));
        bus.invalidate();
        return () => { if (rig.following) rig.follow(null); };
    }, [bus, following]);

    // An object opened in the panel over the world is framed beside the panel (mockup `openObjectMode` → `frameBeside`), once per
    // open: on the next frame whose targets hold it (a tagged object can take a scan to appear).
    const openId = site?.openId ?? null;
    useEffect(() => {
        framing.current = openId;
        if (openId) bus.invalidate();
    }, [bus, openId]);

    // The stage's own hover (its picker's slot) and selection (the proxies' pressed state).
    useEffect(() => bus.onHover((slot) => setMarkHover(slot >= 0 ? bus.keys[slot] ?? null : null)), [bus]);
    useEffect(() => watchMarkSelection(bus, (key) => setPicked((cur) => {
        if (key) return cur?.key === key ? cur : { key, how: 'pointer' };
        const wasMark = cur && live.current.some((t) => t.key === cur.key && t.source === 'mark');
        return wasMark ? null : cur;
    })), [bus]);
    useEffect(() => { setWorldSelected(bus, picked?.key ?? null); }, [bus, picked]);
    // A pick another layer made for its host (the HQ room picking the piece the Room design tab chose) is this layer's pick too.
    useEffect(() => watchWorldSelected(bus, (key) => setPicked((cur) => ((cur?.key ?? null) === key ? cur : key ? { key, how: 'pointer' } : null))), [bus]);
    useEffect(() => () => setWorldSelected(bus, null), [bus]);
    // Walking drops any pick (no badges, no bar while you walk).
    useEffect(() => { if (mode === 'walk') setPicked(null); }, [mode]);

    const ports = useMemo<ActionPorts>(() => ({
        ...(site ? { openPlace: (id: string) => site.openPlace(id), pickPlace: (id: string) => site.pickPlace(id) } : {}),
        selectMark: (key) => { selectMark(bus, key); },
        enterMark: (key) => { enterMark(bus, key); },
        enterFloor: (layerId) => { enterFloor(bus, layerId); },
        ...(graph ? { choose: (tab: 'editor' | 'changes' | 'reviews') => graph.choose(tab) } : {}),
        ...(activity ? { selectAgent: (id: string) => activity.selectAgent(id), focusAsk: (id: string) => activity.focusAsk(id) } : {}),
        // The host's Pause / Resume (an agent's run held at its next step boundary): the agent bar's chip, only where it is passed.
        ...(activity?.pause ? { pause: activity.pause } : {}),
        follow: { following, toggle: (id) => setFollowing((cur) => (cur === id ? null : id)) },
    }), [site, bus, graph, activity, following]);

    const select = useCallback((t: Target) => {
        if (t.source === 'mark') ports.selectMark?.(t.ref);
        else if (t.source === 'place') ports.pickPlace?.(t.ref);
        else if (t.source === 'agent') ports.selectAgent?.(t.ref);
    }, [ports]);

    // A badge (or Enter on it) picks its object; on the picked object it runs the primary verb.
    const pick = useCallback((t: Target, how: PickHow) => {
        if (picked?.key === t.key) { routeOf(AFFORD[t.kind].verb, t, ports)?.(); return; }
        select(t);
        setPicked({ key: t.key, how });
    }, [picked, ports, select]);

    // The ONE ray under a screen point (the hover and a click on an object, and the ground point a Design drag reads).
    const rayAt = useMemo(() => {
        const ray = new Raycaster(), ndc = new Vector2();
        return (clientX: number, clientY: number): Ray | null => {
            const r = gl.domElement.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) return null;
            ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
            ray.setFromCamera(ndc, camera);
            return ray.ray;
        };
    }, [gl, camera]);
    // The object under the pointer on the canvas itself (a badge or plate over it hovers through its own handlers).
    const objectAt = useCallback((e: MouseEvent): Target | null => {
        if (e.target !== gl.domElement) return null;
        const ray = rayAt(e.clientX, e.clientY);
        return ray ? hoverTargetOn(ray, live.current) : null;
    }, [gl, rayAt]);

    // The pointer over the stage (the tooltip follows it, and what it is on hovers), a click on a place object or an agent
    // (it picks it, as its badge does: mockup `useHandle`), and the touch long press (pick what is under the finger).
    useEffect(() => {
        const box = gl.domElement.closest<HTMLElement>('[data-stage]') ?? host;
        if (!box) return undefined;
        let downAt: { x: number; y: number } | null = null;
        const move = (e: PointerEvent) => {
            const r = box.getBoundingClientRect(); pointer.current = { x: e.clientX - r.left, y: e.clientY - r.top };
            setObjectHover(objectAt(e)?.key ?? null);
        };
        const leave = () => { pointer.current = null; setObjectHover(null); };
        const down = (e: PointerEvent) => { downAt = { x: e.clientX, y: e.clientY }; };
        const click = (e: MouseEvent) => {
            // A drag (an orbit or a pan) that ends where it began is still a drag past this slop: no pick.
            if (modeRef.current === 'walk' || !downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > CLICK_SLOP_PX) return;
            const r = box.getBoundingClientRect();
            if (bus.pick(e.clientX - r.left, e.clientY - r.top)?.kind === 'mark') return;
            const t = objectAt(e);
            if (t) { select(t); setPicked({ key: t.key, how: 'pointer' }); }
        };
        const press = (e: Event) => {
            const { x, y } = (e as CustomEvent<StageLongPressDetail>).detail;
            const hit = bus.pick(x, y);
            const key = hit?.kind === 'mark' ? bus.keys[hit.slot] : nearestTo(live.current, bus, x, y)?.key;
            const t = key ? live.current.find((c) => c.key === key) : undefined;
            if (t) { select(t); setPicked({ key: t.key, how: 'pointer' }); }
        };
        box.addEventListener('pointermove', move);
        box.addEventListener('pointerleave', leave);
        box.addEventListener('pointerdown', down);
        box.addEventListener('click', click);
        box.addEventListener(STAGE_LONG_PRESS, press);
        return () => {
            box.removeEventListener('pointermove', move); box.removeEventListener('pointerleave', leave);
            box.removeEventListener('pointerdown', down); box.removeEventListener('click', click); box.removeEventListener(STAGE_LONG_PRESS, press);
        };
    }, [gl, host, bus, select, objectAt]);

    const groundAt = useMemo(() => {
        const ground = new Plane(new Vector3(0, 1, 0), 0), hit = new Vector3();
        // The ground point under a screen point, on the horizontal plane at `height` (a raised floor's top, else y = 0).
        return (clientX: number, clientY: number, height = 0): [number, number] | null => {
            const ray = rayAt(clientX, clientY);
            if (!ray) return null;
            ground.constant = -height;
            return ray.intersectPlane(ground, hit) ? [hit.x, hit.z] : null;
        };
    }, [rayAt]);

    // The stage's hovered mark first (its own picker), else the place object or agent under the pointer.
    const hovered = markHover ?? objectHover;
    const hover = rimTarget(roster, over, focus, hovered);
    useOverlayRoot(host, <InteractionDom bus={bus} copy={copy} ports={ports} roster={roster} live={() => live.current} picked={picked}
        hover={hover} over={over} focus={focus} mode={mode} pointer={() => pointer.current} groundAt={groundAt}
        onPick={pick} onOver={setOver} onFocusKey={setFocus} onClear={() => setPicked(null)} />);

    const byKey = (key: string | null) => (key ? live.current.find((t) => t.key === key) ?? null : null);
    const focusColour = world?.worldFocus ?? colors.worldAccent;
    return <>
        <HoverRim target={() => byKey(over ?? focus ?? hovered)} color={focusColour} />
        <SelectionRing target={() => (mode === 'walk' ? null : byKey(picked?.key ?? null))} color={focusColour} reducedMotion={reducedMotion} />
        <StageHalos targets={() => live.current} accent={colors.worldAccent} warn={colors.warnTop} reducedMotion={reducedMotion} />
        <DesignGizmo target={() => { const t = mode === 'design' ? byKey(picked?.key ?? null) : null; return t?.tag?.move ? t : null; }} color={focusColour} />
    </>;
}

/** Frames the opened object's target beside the panel taking `share` of the stage; false when it is not on show or there is no rig. */
export function frameOpened(bus: StageBus, targets: readonly Target[], openId: string, share: number): boolean {
    const rig = rigOf(bus), projector = bus.projector;
    const target = targets.find((t) => t.ref === openId || t.key === openId);
    if (!rig || !projector || !target) return false;
    const [x, z] = centreOf(target);
    frameBeside(rig, x, z, share, projector.width / Math.max(1, projector.height));
    return true;
}

/** The target whose object top is nearest a screen point, within PRESS_PX. */
function nearestTo(targets: readonly Target[], bus: StageBus, x: number, y: number): Target | null {
    const projector = bus.projector;
    if (!projector) return null;
    let best: Target | null = null, bestD = PRESS_PX;
    for (const t of targets) {
        const at = screenOf(projector, anchorOf(t));
        const d = at ? Math.hypot(at.x - x, at.y - y) : Infinity;
        if (d < bestD) { bestD = d; best = t; }
    }
    return best;
}
