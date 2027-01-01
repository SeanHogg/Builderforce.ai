/**
 * The sessions' labels (the design's `zoneBadge`): each stands at the far edge of its session's area and is the button that enters
 * it, so a keyboard and a finger reach what a click on the ground does. Placed every frame like the World's other signs, with the same
 * one read pass and one write pass.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';
import { sessionFacts, sessionWayIn } from '../../../viewSpec/sessions/SessionList';
import { sessionTone, type StandingSession } from '../../../viewSpec/sessions/worldSessions';
import type { StageBus } from '../../anchor/stageBus';
import { sizeWatch } from '../../sizeWatch';
import { DRAWER_STRIP_PX, pinOnStage, type PlacedSign } from '../signs/keepOnStage';
import { applySignWrites, SignSizes, type SignWrite } from '../signs/signFrame';
import './sessionPlates.css';

const CLEAR_DRAWER = { left: DRAWER_STRIP_PX } as const;

export interface SessionPlatesProps {
    bus: StageBus;
    sessions: readonly StandingSession[];
    entered: string | null;
    copy: AgentWorldCopy;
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
    const move = useCallback(() => {
        const projector = bus.projector;
        if (!projector) return;
        const xy = new Float64Array(2), placed: PlacedSign[] = [], writes: SignWrite[] = [];
        for (const { id, stand: { area } } of sessions) {
            const el = plates.current.get(id);
            if (!el) continue;
            const ok = projector.project((area.x + area.w / 2) * U, 0, area.y * U, xy);
            const at = pinOnStage({ ok, x: xy[0]!, y: xy[1]! }, sizes.get(el), projector, placed, CLEAR_DRAWER);
            writes.push({ el, hidden: !at, at });
        }
        if (applySignWrites(writes, sizes)) bus.invalidate();
    }, [bus, sessions, sizes]);
    useLayoutEffect(() => { move(); return bus.onFrame(move); }, [move, bus]);
    return <div className="aw-session-plates">
        {sessions.map((session) => {
            const { id, title } = session, here = id === entered, [count, ...more] = sessionFacts(session, copy);
            return <button key={id} type="button" className="aw-session-plate" data-session={id} aria-current={here ? 'true' : undefined} hidden
                ref={(el) => { if (el) plates.current.set(id, el); else plates.current.delete(id); }}
                style={{ '--session-tone': sessionTone(session.stand.area.hue) } as CSSProperties}
                aria-label={[sessionWayIn(title, here, copy), count, ...more].join('. ')} title={sessionWayIn(title, here, copy)}
                onClick={() => { if (!here) onEnter(id); }}>
                <i aria-hidden="true" data-running={session.running ? '' : undefined} /><b>{title}</b><small>{session.objectCount}</small>
                {session.needsYou > 0 ? <em>{session.needsYou}</em> : null}
            </button>;
        })}
    </div>;
}
