/**
 * The sessions' labels (the design's `zoneBadge`): each stands at the far edge of its session's area and is the button that enters
 * it, so a keyboard and a finger reach what a click on the ground does. Placed every frame like the World's other signs, with the same
 * one read pass and one write pass.
 */

import { sessionTone } from '@builderforce/creation-canvas-contract';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';
import { sessionFacts, sessionWayIn } from '../../../viewSpec/sessions/SessionList';
import type { StandingSession } from '../../../viewSpec/sessions/worldSessions';
import type { StageBus } from '../../anchor/stageBus';
import { sizeWatch } from '../../sizeWatch';
import { DRAWER_STRIP_PX, pinOnStage, type PlacedSign } from '../signs/keepOnStage';
import { placedSignsOf } from '../signs/placedSigns';
import { applySignWrites,SignSizes, type SignWrite } from '../signs/signFrame';
import './sessionPlates.css';

/**
 * A label without room at its own area hides; stepping down, many of them cover the towns and the sea. Zooming in gives it room, and
 * All sessions lists every one. Those that wait for the person are placed early, and hide too: several would still cascade.
 */
const AT_ITS_AREA = { left: DRAWER_STRIP_PX, still: true } as const;
/** The session the person is in keeps its label: it steps below what is in its way. */
const ENTERED = { left: DRAWER_STRIP_PX } as const;
/** More labels than this at once are no help to anybody: zoomed in, each session has its own, and All sessions lists them. */
export const MOST_LABELS = 40;

/** What one frame works in, kept for the next: a moving camera makes no garbage. */
interface Frame { xy: Float64Array; anchor: { ok: boolean; x: number; y: number }; placed: PlacedSign[]; writes: SignWrite[] }

/** Who keeps a label where not everybody can: the session the person is in, then who waits for them, then who is at work. */
const firstShown = ({ id, needsYou, running }: StandingSession, entered: string | null): number =>
    (id === entered ? 4 : 0) + (needsYou > 0 ? 2 : 0) + (running ? 1 : 0);

export interface SessionPlatesProps {
    bus: StageBus;
    sessions: readonly StandingSession[];
    entered: string | null;
    copy: AgentWorldCopy;
    /** One was chosen, the one the person is in included: what that means is its owner's. */
    onEnter: (id: string) => void;
}

export function SessionPlates({ bus, sessions, entered, copy, onEnter }: SessionPlatesProps) {
    const plates = useRef(new Map<string, HTMLElement>());
    const [sizes] = useState(() => new SignSizes());
    const [watch] = useState(() => sizeWatch((changed) => { for (const el of changed) sizes.invalidate(el); bus.invalidate(); }));
    useEffect(() => () => watch.stop(), [watch]);
    useLayoutEffect(() => {
        const live = [...plates.current.values()];
        sizes.refresh(live);
        watch.watch(live);
    }, [sessions, entered, copy, sizes, watch]);
    const inTurn = useMemo(() => [...sessions].sort((a, b) => firstShown(b, entered) - firstShown(a, entered)), [sessions, entered]);
    const [frame] = useState<Frame>(() => ({ xy: new Float64Array(2), anchor: { ok: false, x: 0, y: 0 }, placed: [], writes: [] }));
    const move = useCallback(() => {
        const projector = bus.projector;
        if (!projector) return;
        const { xy, anchor, placed, writes } = frame;
        placed.length = 0;
        // Clear of the towns' and places' signs, which stand first.
        for (const sign of placedSignsOf(bus)) placed.push(sign);
        const most = placed.length + MOST_LABELS;
        let count = 0;
        for (const { id, stand: { area } } of inTurn) {
            const el = plates.current.get(id);
            if (!el) continue;
            anchor.ok = placed.length < most && projector.project((area.x + area.w / 2) * U, 0, area.y * U, xy);
            anchor.x = xy[0]!; anchor.y = xy[1]!;
            const at = anchor.ok ? pinOnStage(anchor, sizes.get(el), projector, placed, id === entered ? ENTERED : AT_ITS_AREA) : null;
            const write = writes[count] ??= { el, hidden: true };
            write.el = el; write.hidden = !at; write.at = at;
            count += 1;
        }
        writes.length = count;
        if (applySignWrites(writes, sizes)) bus.invalidate();
    }, [bus, entered, frame, inTurn, sizes]);
    useLayoutEffect(() => { move(); return bus.onFrame(move); }, [move, bus]);
    return <div className="aw-session-plates">
        {sessions.map((session) => {
            const { id, title } = session, here = id === entered, [count, ...more] = sessionFacts(session, copy);
            return <button key={id} type="button" className="aw-session-plate" data-session={id} aria-current={here ? 'true' : undefined} hidden
                ref={(el) => { if (el) plates.current.set(id, el); else plates.current.delete(id); }}
                style={{ '--session-tone': sessionTone(session.stand.area.hue) } as CSSProperties}
                aria-label={[sessionWayIn(title, here, copy), count, ...more].join('. ')} title={sessionWayIn(title, here, copy)}
                onClick={() => onEnter(id)}>
                <i aria-hidden="true" data-running={session.running ? '' : undefined} /><b>{title}</b><small>{session.objectCount}</small>
                {session.needsYou > 0 ? <em>{session.needsYou}</em> : null}
                <span className="aw-session-plate__in" aria-hidden="true">›</span>
            </button>;
        })}
    </div>;
}
