/** What stands over the ground while a session is worked on: the bar at the top that says what to do, and the tag on the outline. */

import { useEffect, useRef, type ReactNode } from 'react';
import { clampTo } from '@builderforce/agent-world/stage';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';
import { finishResize, type ManagedSessions } from '../../../viewSpec/sessions/sessionActions';
import { useDeskAim, useDeskState, type GroundTask, type SessionDesk } from '../../../viewSpec/sessions/sessionDesk';
import { canMerge } from '../../../viewSpec/sessions/sessionMoves';
import { aimText, problemText, whyNotThere } from '../../../viewSpec/sessions/sessionWords';
import { SessionActionRow } from '../../../viewSpec/sessions/SessionActionRow';
import type { StageBus } from '../../anchor/stageBus';
import { useStageFrame } from '../../interaction/project';
import { DRAWER_STRIP_PX, HUD_PX, RAIL_PX } from '../signs/keepOnStage';

/** The tag never goes up into the bar. */
const TAG_TOP = HUD_PX + 96;
const TAG_GAP = 10;
const xy = new Float64Array(2);

/** The outline's tag: the session's name, its size and what stopped it, or why it may not stand there. */
export function SessionTag({ bus, desk, title, copy }: { bus: StageBus; desk: SessionDesk; title: string; copy: AgentWorldCopy }) {
    const aim = useDeskAim(desk), el = useRef<HTMLDivElement>(null);
    useStageFrame(bus, (projector) => {
        const node = el.current, area = desk.aim?.area;
        if (!node) return;
        const shown = area && projector.project((area.x + area.w / 2) * U, 0, area.y * U, xy);
        node.hidden = !shown;
        if (!shown) return;
        const half = node.offsetWidth / 2, left = DRAWER_STRIP_PX + half;
        node.style.left = `${Math.round(clampTo(xy[0]!, left, Math.max(left, projector.width - RAIL_PX - half)))}px`;
        node.style.top = `${Math.round(clampTo(xy[1]! - TAG_GAP, TAG_TOP, Math.max(TAG_TOP, projector.height - TAG_GAP)))}px`;
    });
    return <div ref={el} className="aw-session-tag" data-state={aim && whyNotThere(aim) ? 'refused' : aim?.stoppedBy ? 'stopped' : undefined} hidden role="status" data-testid="aw-session-tag">
        <b>{title}</b>{aim ? <span>{aimText(aim, copy)}</span> : null}
    </div>;
}

/** A sentence with the session's name in bold. */
function named(template: string, name: string): ReactNode {
    const [before, after] = template.split('{name}');
    return after === undefined ? template : <>{before}<b>{name}</b>{after}</>;
}

export function WorkBar({ sessions, task, title, onPlace, copy }: { sessions: ManagedSessions; task: GroundTask; title: string; onPlace: () => void; copy: AgentWorldCopy }) {
    const { desk } = sessions.manage, { busy, problem } = useDeskState(desk), main = useRef<HTMLButtonElement>(null);
    // The keyboard goes to what puts it down: Enter places it, and the arrow keys move the outline.
    useEffect(() => { main.current?.focus({ preventScroll: true }); }, [task]);
    const entry = task.kind === 'place' ? undefined : sessions.list.find(({ id }) => id === task.id);
    const fresh = task.kind === 'resize' && task.fresh === true;
    const others = entry !== undefined && canMerge(entry) && sessions.list.some((other) => other.id !== entry.id && canMerge(other));
    return <div className="aw-session-bar" role="group" aria-label={copy.sessionActions} data-testid="aw-session-bar">
        {entry && !fresh ? <SessionActionRow sessions={sessions} entry={entry} value={task.kind} copy={copy} /> : null}
        <p>{task.kind === 'place' ? named(copy.sessionPlacing, title) : task.kind === 'move' ? named(copy.sessionMoving, title)
            : <>{named(fresh ? copy.sessionPlaced : copy.sessionResizing, title)}{others && !fresh ? ` ${copy.sessionShiftMerge}` : null}</>}</p>
        {task.kind === 'resize' ? null : <ul className="aw-session-bar__key"><li data-open="">{copy.sessionOpenGround}</li><li>{copy.sessionTakenGround}</li></ul>}
        {task.kind === 'resize'
            ? <button ref={main} type="button" className="ds-btn primary" disabled={busy} onClick={() => finishResize(sessions, task)}>{copy.sessionDone}</button>
            : <>
                <button ref={main} type="button" className="ds-btn primary" disabled={busy} onClick={onPlace}>{copy.sessionPlaceHere}</button>
                <button type="button" className="ds-btn" disabled={busy} onClick={() => desk.stop()}>{copy.sessionCancel}</button>
            </>}
        {problem ? <p className="aw-session-bar__problem" role="alert">{problemText(problem, copy, task.kind !== 'resize')}</p> : null}
    </div>;
}

/** `name`: the session that still needs a second one. Absent: both are chosen, and the outline shows what they become. */
export function MergeBar({ name, onCancel, copy }: { name: string | undefined; onCancel: () => void; copy: AgentWorldCopy }) {
    return <div className="aw-session-bar" role="status" data-testid="aw-session-bar">
        <p>{name === undefined ? copy.sessionMergeOutline : named(copy.sessionMergeChoose, name)}</p>
        {name === undefined ? null : <button type="button" className="ds-btn" onClick={onCancel}>{copy.sessionCancel}</button>}
    </div>;
}
