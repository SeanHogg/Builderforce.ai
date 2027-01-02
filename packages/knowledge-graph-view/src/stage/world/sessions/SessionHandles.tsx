/**
 * The eight handles of the session that is resized, on its edges and corners as the camera turns. Each is a real button: a drag or the
 * arrow keys size the session, as far as the ground lets it. The same grips, sides and places as the field's objects have.
 */

import { useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon } from '@builderforce/design-system/react';
import type { Projector } from '@builderforce/stage3d/kit';
import { fillTemplate } from '../../../template';
import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';
import type { SessionAim, SessionDesk } from '../../../viewSpec/sessions/sessionDesk';
import { aimResized } from '../../../viewSpec/sessions/sessionMoves';
import type { StageBus } from '../../anchor/stageBus';
import { GRIP_PX, putGrip } from '../../interaction/gripSpots';
import { dragPointer } from '../../interaction/pointerDrag';
import { useStageFrame } from '../../interaction/project';
import { useStageCover, type StageCover } from '../../interaction/stageCover';
import { keepGrips, sidePointsOf, type ScreenPoint } from '../field/fieldScreen';
import { RESIZE_SIDES, type ResizeSide } from '../field/resizeSides';
import type { GroundPoint } from '../field/ribbons';
import { groundRectOfArea, type GroundObstacle } from './sessionGround';

const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const BIG_STEP = 4;
/** Corners first: where there is no room for all, they are the ones that stay. */
const SIDES = [...RESIZE_SIDES].sort((a, b) => Math.abs(b.sx * b.sz) - Math.abs(a.sx * a.sz));

type Area = SessionAim['area'];

export interface SessionHandlesProps {
    bus: StageBus;
    desk: SessionDesk;
    title: string;
    /** Where it stands now. */
    area: Area;
    obstacles: readonly GroundObstacle[];
    groundAt(clientX: number, clientY: number): GroundPoint | null;
    /** A handle was let go. */
    onSettle(aim: SessionAim): void;
    copy: AgentWorldCopy;
}

export function SessionHandles({ bus, desk, title, area, obstacles, groundAt, onSettle, copy }: SessionHandlesProps) {
    const root = useRef<HTMLDivElement>(null), els = useRef(new Map<string, HTMLButtonElement>());
    const coversOf = useStageCover(bus, () => root.current);
    const placed = useRef<{ key: string; area: Area; covers: StageCover } | null>(null);
    useStageFrame(bus, (projector: Projector) => {
        const shown = desk.aim?.area ?? area, covers = coversOf(projector), was = placed.current;
        if (was?.key === projector.key && was.area === shown && was.covers === covers) return;
        placed.current = { key: projector.key, area: shown, covers };
        const size = els.current.get(SIDES[0]!.id)?.offsetHeight || GRIP_PX, on = sidePointsOf(projector, groundRectOfArea(shown), size);
        const stands: { el: HTMLElement; at: ScreenPoint }[] = [];
        for (const { id, sx, sz } of SIDES) {
            const el = els.current.get(id), at = on(sx, sz);
            if (el && at) stands.push({ el, at }); else if (el) el.hidden = true;
        }
        keepGrips(stands.map(({ at }) => at), size, projector, covers).forEach((point, i) => putGrip(stands[i]!.el, point, false));
    });

    const press = (e: ReactPointerEvent<HTMLButtonElement>, side: ResizeSide) => {
        const from = e.button === 0 && !desk.state.busy ? groundAt(e.clientX, e.clientY) : null;
        if (!from) return;
        const aimed = (at: PointerEvent): SessionAim | null => {
            const to = groundAt(at.clientX, at.clientY);
            return to && aimResized(area, side, to.x - from.x, to.z - from.z, obstacles);
        };
        dragPointer(e.currentTarget, e.pointerId, {
            move: (at) => { const aim = aimed(at); if (aim) desk.point(aim); },
            up: (at) => { const aim = aimed(at) ?? desk.aim; if (aim && !sameArea(aim.area, area)) onSettle(aim); else desk.point(null); },
            cancel: () => desk.point(null),
        });
    };
    const key = (e: KeyboardEvent<HTMLButtonElement>, side: ResizeSide) => {
        const arrow = ARROWS[e.key];
        if (!arrow) return;
        e.preventDefault();
        e.stopPropagation();
        if (desk.state.busy) return;
        const step = e.shiftKey ? BIG_STEP : 1, aim = aimResized(area, side, arrow[0] * step, arrow[1] * step, obstacles);
        desk.point(aim);
        if (!sameArea(aim.area, area)) onSettle(aim);
    };

    return <div ref={root} className="aw-grips" data-testid="aw-session-handles">{SIDES.map((side) => {
        const label = fillTemplate(side.name ? copy.resizeSideLabel : copy.resizeLabel, { name: title, side: side.name ? copy[side.name] : undefined });
        return <button key={side.id} type="button" className="aw-handle aw-grip" data-m="dot" data-side={side.id} data-session-handle="" hidden
            aria-label={label} title={label} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
            ref={(el) => { if (el) els.current.set(side.id, el); else els.current.delete(side.id); }}
            onPointerDown={(e) => press(e, side)} onKeyDown={(e) => key(e, side)}>
            <i><Icon name="maximize" size={13} /></i>
        </button>;
    })}</div>;
}

const sameArea = (a: Area, b: Area): boolean => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
