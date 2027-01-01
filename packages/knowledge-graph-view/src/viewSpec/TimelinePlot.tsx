/** The timeline's strip: the lanes, commits, waits and reviews drawn on one canvas, the pointer on it, and the same things as buttons for the keyboard. */
import { useLayoutEffect, useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { AgentIdentity } from '@builderforce/agent-world/stage';
import type { AgentWorldCopy } from './agentWorldTypes';
import type { Commit } from '../sourceTypes';
import { fillTemplate } from '../template';
import { drawTimeline } from './timelineCanvas';
import { DIAMOND_PX, plotWidth, ratioAtX } from './timelineLanes';
import type { TimelinePlayback } from './useTimelinePlayback';

/** How close (CSS px) a pointer release must land to a diamond to replay that commit. */
const HIT_PX = 8;

export interface TimelinePlotProps {
    copy: AgentWorldCopy;
    agents?: readonly AgentIdentity[] | undefined;
    playback: TimelinePlayback;
    commits?: readonly Commit[] | undefined;
    selected: (sha: string) => boolean;
    /** Says which commits `selected` names: the strip is drawn again when it changes. */
    selection: string;
    onReplay: (sha: string) => void;
    openChanges?: (() => void) | undefined;
    /** The host rebuilds the world at a moment: waits and reviews can be gone to. */
    canScrub: boolean;
}

export function TimelinePlot({ copy, agents, playback, commits, selected, selection, onReplay, openChanges, canScrub }: TimelinePlotProps) {
    const { model, cursor, period, end, files, holdAt, moveTo } = playback;
    const canvas = useRef<HTMLCanvasElement>(null);
    const byId = useMemo(() => new Map(agents?.map(agent => [agent.id, agent])), [agents]);
    useLayoutEffect(() => {
        if (canvas.current) drawTimeline(canvas.current, model, cursor, selected, byId);
    }, [model, cursor, selection, byId]); // eslint-disable-line react-hooks/exhaustive-deps

    const scrubTo = (event: ReactPointerEvent<HTMLCanvasElement>) => {
        if (model.empty) return;
        const box = event.currentTarget.getBoundingClientRect();
        const ratio = ratioAtX(event.clientX - box.left, box.width);
        holdAt(ratio >= 1 ? period && end : model.start + ratio * model.span);
    };
    const release = (event: ReactPointerEvent<HTMLCanvasElement>) => {
        const box = event.currentTarget.getBoundingClientRect();
        const x = event.clientX - box.left - DIAMOND_PX;
        let nearest: string | undefined, distance = HIT_PX;
        for (const m of model.marks) {
            const dx = Math.abs(((m.at - model.start) / model.span) * plotWidth(box.width) - x);
            if (dx <= distance) { nearest = m.sha; distance = dx; }
        }
        if (nearest) { moveTo(undefined); onReplay(nearest); }
    };
    return (
        <div className="aw-timeplot">
            <canvas ref={canvas} className="aw-lanes" aria-hidden="true" data-testid="agent-world-lanes"
                onPointerDown={event => { event.currentTarget.setPointerCapture?.(event.pointerId); scrubTo(event); }}
                onPointerMove={event => { if (event.currentTarget.hasPointerCapture?.(event.pointerId)) scrubTo(event); }}
                onPointerUp={release} />
            {/* The lanes and diamonds for the keyboard and assistive tech: the canvas only draws them. */}
            <div className="aw-sr">
                {files.length && !period ? <button type="button" onClick={openChanges}>{copy.tabChanges}</button> : null}
                {commits?.map(c => <button type="button" className="aw-commit" key={c.sha} aria-label={c.title + ' · ' + c.sha} title={c.title}
                    aria-pressed={selected(c.sha)} onClick={() => onReplay(c.sha)} />)}
                {canScrub ? model.waits.map(wait => <button type="button" className="aw-wait" key={'w' + wait.agentId + wait.ts}
                    aria-label={fillTemplate(copy.timelineWaiting, { agent: wait.agentId })} onClick={() => holdAt(wait.ts)} />) : null}
                {canScrub ? model.flags.map(at => <button type="button" className="aw-flag" key={'f' + at}
                    aria-label={copy.timelineReview} onClick={() => holdAt(at)} />) : null}
            </div>
        </div>
    );
}
