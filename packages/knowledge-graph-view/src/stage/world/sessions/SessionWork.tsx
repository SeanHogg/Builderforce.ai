/**
 * What is being done to a session, on the ground (`sessionDesk.ts`): placing and moving over lit ground, resizing from its eight
 * handles, and the outline of two sessions merged into one. The pointer and the keyboard aim; the placement rule answers; the panel is
 * out of the way meanwhile. Mounted only while there is something to draw.
 */

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { pushEscapeLayer, rigOf } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { useThemeColors } from '../../../scene/themeColors';
import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';
import { settleHere, startSessionMerge, type ManagedSessions } from '../../../viewSpec/sessions/sessionActions';
import { isGroundTask, useDeskState, type GroundTask, type SessionAim, type SessionTask } from '../../../viewSpec/sessions/sessionDesk';
import { DRAG_SNAP, FIRST_REACH, aimAt, aimDrawn, inHand, inTheWayOf, middleOf, planSessionMerge, selvesOf, standingOf } from '../../../viewSpec/sessions/sessionMoves';
import { reasonOf } from '../../../viewSpec/sessions/sessionWords';
import { sessionTone, standsOnGround } from '../../../viewSpec/sessions/worldSessions';
import type { StageBus } from '../../anchor/stageBus';
import { holdGround } from '../../interaction/groundHold';
import { useOverlayRoot } from '../../interaction/overlayRoot';
import { stageBoxOf } from '../../interaction/stageBox';
import { claimPicks } from '../../interaction/stagePick';
import { bindFieldGestures, type FieldGesturePorts } from '../field/fieldGestures';
import { toneOf, type GroundPoint, type Ribbons } from '../field/ribbons';
import { useRibbonMesh } from '../field/useRibbonMesh';
import { focusGround, worldCameraOf } from '../field/worldCamera';
import { drawLitGround, type LitTones } from './litGround';
import { groundRectOfArea, sessionAt, type GroundObstacle } from './sessionGround';
import { SessionHandles } from './SessionHandles';
import { MergeBar, SessionTag, WorkBar } from './SessionWorkBar';
import './sessionWork.css';

/** Over the sessions' areas, the lit ground under the outline. */
const LIT = { y: 0.03, order: 2 } as const;
const OUTLINE = { y: 0.05, order: 3, fill: 0.3, half: 0.16 } as const;
/** A press that went less far than this, design units, is a click and not a drawing. */
const DRAWN_FROM = 1;
/** So much ground is in view while a person looks for a place, and so much round a session they resize. */
const PLACING_VIEW = { width: 76, depth: 60 } as const;
const RESIZE_ROOM = 2;
const ARROWS: Readonly<Record<string, GroundPoint>> = { ArrowLeft: { x: -1, z: 0 }, ArrowRight: { x: 1, z: 0 }, ArrowUp: { x: 0, z: -1 }, ArrowDown: { x: 0, z: 1 } };
const BIG_STEP = 4;

export interface SessionWorkProps { bus: StageBus; sessions: ManagedSessions; copy: AgentWorldCopy; panelShare?: (() => number) | undefined }

/** Says that this ground shows the tasks, and draws the one under way. */
export function SessionWork(props: SessionWorkProps) {
    const { desk } = props.sessions.manage, { task } = useDeskState(desk);
    useEffect(() => desk.showGround(), [desk]);
    if (isGroundTask(task)) return <GroundWork {...props} task={task} />;
    return task?.kind === 'merge' || task?.kind === 'pickMerge' ? <MergeWork {...props} task={task} /> : null;
}

/** The DOM over the canvas that this work draws into. */
function useStageHost(): HTMLElement | null {
    return useThree((state) => state.gl.domElement).parentElement;
}

/** The pointer's own listeners are asked at each event, so they read what is so now. */
function useLatest<Value>(value: Value): { readonly current: Value } {
    const ref = useRef(value);
    ref.current = value;
    return ref;
}

function useTones(): { lit: LitTones; refused: string } | null {
    const colors = useThemeColors(useThree((state) => state.gl.domElement));
    return useMemo(() => colors && {
        lit: {
            open: toneOf(colors.nodeEntity, 0.27), grid: toneOf(colors.text, 0.16), shore: toneOf(colors.text, 0.9),
            taken: toneOf(colors.errorText, 0.14), hatch: toneOf(colors.errorText, 0.55), edge: toneOf(colors.errorText, 0.9),
        },
        refused: colors.errorText,
    }, [colors]);
}

/** An outline on the ground, filled faintly. */
function drawOutline(ribbons: Ribbons, area: SessionAim['area'], css: string): void {
    const rect = groundRectOfArea(area);
    ribbons.strip([{ x: rect.x, z: area.y }, { x: rect.x, z: area.y + area.h }], area.w / 2, OUTLINE.y, toneOf(css, OUTLINE.fill));
    ribbons.outline(rect, OUTLINE.half, OUTLINE.y, toneOf(css));
}

function LitGround({ obstacles, tones }: { obstacles: readonly GroundObstacle[]; tones: LitTones }) {
    const mesh = useRibbonMesh((ribbons) => drawLitGround(ribbons, obstacles, tones, LIT.y), [obstacles, tones], LIT.order);
    return <group scale={U}><primitive object={mesh} /></group>;
}

const typing = (target: EventTarget | null): boolean => target instanceof HTMLElement && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName));
const contains = (area: SessionAim['area'], at: GroundPoint): boolean => sessionAt(at, [{ id: 'it', area }]) !== null;

function GroundWork({ bus, sessions, copy, panelShare, task }: SessionWorkProps & { task: GroundTask }) {
    const { desk } = sessions.manage, { gl } = useThree();
    const camera = useMemo(() => worldCameraOf(bus), [bus]);
    const { list, taken, sites } = sessions;
    const obstacles = useMemo(() => inTheWayOf({ list, taken, sites }, selvesOf(task)), [list, taken, sites, task]);
    const hand = useMemo(() => inHand(task, { list }), [list, task]);
    const now = useLatest({ sessions, task, hand, obstacles });
    /** Where the person points, before it goes to the nearest free ground. */
    const spot = useRef<GroundPoint | null>(null);

    const point = useCallback((at: GroundPoint, reach?: number) => {
        const { hand: held, obstacles: inTheWay } = now.current;
        if (!held) return;
        spot.current = at;
        desk.point(aimAt(at, held.size, inTheWay, reach));
    }, [desk, now]);
    /** The outline is where it goes. On ground it may not have, the reason is said and it stays in hand. */
    const settle = useCallback((aim: SessionAim | null) => {
        if (!aim || desk.state.busy) return;
        if (aim.refusal) desk.report({ code: 'ground', why: reasonOf(aim.refusal) });
        else void settleHere(now.current.sessions, now.current.task, aim);
    }, [desk, now]);

    // It begins with an outline on a spot that fits, near what the person looks at; or round the session that is resized.
    const ready = hand !== null;
    useEffect(() => {
        const { hand: held } = now.current;
        if (!ready || !held) return;
        if (task.kind === 'resize') {
            const rect = groundRectOfArea(held.area!);
            focusGround(bus, { ...rect, width: rect.width * RESIZE_ROOM, depth: rect.depth * RESIZE_ROOM }, panelShare?.());
            return;
        }
        point(held.area ? middleOf(held.area) : camera.view(), FIRST_REACH);
        if (desk.aim) focusGround(bus, { ...middleOf(desk.aim.area), ...PLACING_VIEW }, panelShare?.());
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each task, when what it is about is known
    }, [bus, camera, task, ready]);

    useEffect(() => holdGround(bus), [bus]);
    useEffect(() => claimPicks(bus, () => true), [bus]);
    useEffect(() => pushEscapeLayer(() => desk.stop(), 'mode'), [desk]);
    useEffect(() => {
        const box = stageBoxOf(gl.domElement);
        if (!box) return undefined;
        box.dataset.groundUse = 'session';
        return () => { delete box.dataset.groundUse; };
    }, [gl]);

    useEffect(() => {
        if (task.kind === 'resize') return undefined;
        const key = (e: KeyboardEvent) => {
            const arrow = ARROWS[e.key], from = spot.current;
            if (!arrow || !from || e.defaultPrevented || typing(e.target)) return;
            e.preventDefault();
            e.stopPropagation();
            const step = e.shiftKey ? BIG_STEP : 1;
            point({ x: from.x + arrow.x * step, z: from.z + arrow.z * step });
        };
        window.addEventListener('keydown', key, true);
        return () => window.removeEventListener('keydown', key, true);
    }, [point, task]);

    useEffect(() => {
        const box = stageBoxOf(gl.domElement);
        if (!box) return undefined;
        /** What a drag makes of it: a new session is drawn, one that is resized moves along. */
        const dragged = (points: readonly GroundPoint[]): SessionAim | null => {
            const { task: doing, hand: held, obstacles: inTheWay } = now.current, from = points[0], to = points[points.length - 1];
            if (!held || !from || !to) return null;
            const far = Math.hypot(to.x - from.x, to.z - from.z) >= DRAWN_FROM;
            if (doing.kind === 'place') return far ? aimDrawn(from, to, inTheWay) : aimAt(to, held.size, inTheWay);
            if (!far || !held.area) return null;
            const middle = middleOf(held.area);
            return aimAt({ x: middle.x + to.x - from.x, z: middle.z + to.z - from.z }, held.size, inTheWay, DRAG_SNAP);
        };
        const ports: FieldGesturePorts = {
            gesture: (shift, e) => {
                const { task: doing, hand: held, sessions: all } = now.current;
                if (desk.state.busy || !held) return null;
                if (doing.kind !== 'resize') return doing.kind === 'place' ? 'area' : 'place';
                const at = e && camera.groundAt(e.clientX, e.clientY);
                if (!at || !held.area) return null;
                if (contains(held.area, at)) return 'draw';
                return shift && otherAt(all, at, doing.id) ? 'box' : null;
            },
            cameraPointers: () => rigOf(bus)?.pointers ?? null,
            groundAt: camera.groundAt,
            onMarkStart: () => undefined,
            onMark: (points) => { const aim = dragged(points); if (aim) desk.point(aim); },
            onMarkEnd: (points) => settle(dragged(points)),
            onBox: () => undefined,
            onBoxEnd: () => undefined,
            // Shift and a click on another session: the two become one.
            onTap: (x, y) => {
                const { task: doing, sessions: all } = now.current, at = camera.groundAt(x, y);
                const other = at && doing.kind === 'resize' ? otherAt(all, at, doing.id) : null;
                if (other && doing.kind === 'resize') startSessionMerge(all, doing.id, other);
            },
            onPlaceMove: (at) => { if (at) point(at); },
            onPlace: (at) => { point(at); settle(desk.aim); },
            onCancel: () => { if (now.current.task.kind === 'resize') desk.point(null); },
        };
        return bindFieldGestures(box, gl.domElement, () => ports);
    }, [bus, gl, camera, desk, now, point, settle]);

    const tones = useTones(), hue = hand?.hue ?? 0, refused = tones?.refused;
    const follow = useMemo(() => ({ subscribe: desk.subscribeAim }), [desk]);
    const outline = useRibbonMesh((ribbons) => {
        const { aim } = desk;
        if (aim && refused) drawOutline(ribbons, aim.area, aim.refusal ? refused : sessionTone(hue));
    }, [hue, refused], OUTLINE.order, follow);

    useOverlayRoot(useStageHost(), hand ? <>
        <SessionTag bus={bus} desk={desk} title={hand.title} copy={copy} />
        {task.kind === 'resize' && hand.area ? <SessionHandles bus={bus} desk={desk} title={hand.title} area={hand.area} obstacles={obstacles} groundAt={camera.groundAt} onSettle={settle} copy={copy} /> : null}
        <WorkBar sessions={sessions} task={task} title={hand.title} onPlace={() => settle(desk.aim)} copy={copy} />
    </> : null);

    return <>
        {tones && hand && task.kind !== 'resize' ? <LitGround obstacles={obstacles} tones={tones.lit} /> : null}
        <group scale={U}><primitive object={outline} /></group>
    </>;
}

/** Another session under a ground point. */
const otherAt = (sessions: ManagedSessions, at: GroundPoint, self: string): string | null =>
    sessionAt(at, sessions.list.filter(standsOnGround).filter(({ id }) => id !== self).map(({ id, stand }) => ({ id, area: stand.area })));

/** The merged session's outline, before anything changes; while the second one is still to be chosen, only what to do. */
function MergeWork({ bus, sessions, copy, panelShare, task }: SessionWorkProps & { task: Extract<SessionTask, { kind: 'merge' | 'pickMerge' }> }) {
    const { desk } = sessions.manage;
    const plan = useMemo(() => (task.kind === 'merge' ? planSessionMerge(sessions, task.ids, task.keep) : null), [sessions, task]);
    const outline = useRibbonMesh((ribbons) => { if (plan) drawOutline(ribbons, plan.area, sessionTone(plan.area.hue)); }, [plan], OUTLINE.order);
    const { x, y, w, h } = plan?.area ?? { x: 0, y: 0, w: 0, h: 0 };
    useEffect(() => {
        if (w > 0) focusGround(bus, { x: x + w / 2, z: y + h / 2, width: w * RESIZE_ROOM, depth: h * RESIZE_ROOM }, panelShare?.());
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the outline is framed again only when it is elsewhere
    }, [bus, x, y, w, h]);
    const first = task.kind === 'pickMerge' ? standingOf(sessions, task.id)?.title : undefined;
    useOverlayRoot(useStageHost(), <MergeBar name={first} onCancel={() => desk.stop()} copy={copy} />);
    return <group scale={U}><primitive object={outline} /></group>;
}
