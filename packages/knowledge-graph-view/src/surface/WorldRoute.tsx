import { useCallback, useContext, useSyncExternalStore } from 'react';
import { CopiedNote, CopyFallback, useCopyText } from '../copyText';
import type { KnowledgeGraphLabels } from '../labels';
import { StageBusContext } from '../stage/anchor/stageBus';
import { useMarkBadge } from '../stage/anchor/useMarkBadge';
import { cssVar } from '../scene/themeColors';
import type { PathModel } from './path';
import type { Station } from './stations';
import { pathMermaid } from './sequenceText';
import { Action, StepControls } from './StepControls';

interface RouteProps {
    path: PathModel;
    step: number;
    labels: KnowledgeGraphLabels;
    onStep(n: number): void;
    pathTitle?: string | null | undefined;
    stations?: ReadonlyMap<string, Station> | undefined;
    simulation?: boolean;
}

type StopProps = {
    stop: PathModel['stops'][number];
    index: number;
    active: boolean;
    onStep(index: number): void;
    title?: string | undefined;
};

function StopButton({ stop, index, active, title, onStep }: StopProps) {
    return <button className="ds-btn" type="button" aria-label={stop.name} title={title ?? stop.name}
        aria-current={active ? 'step' : undefined} onClick={() => onStep(index)}>
        <b aria-hidden="true">{index + 1}</b> {stop.name}
    </button>;
}

function ProjectedStops({ stops }: { stops: StopProps[] }) {
    const element = useMarkBadge<HTMLLIElement>(`st:${stops[0]!.stop.id}`);
    return <li ref={element} style={{ display: 'grid', gap: 2, visibility: 'hidden', position: 'absolute', top: 0, left: 0, pointerEvents: 'auto' }}>
        {stops.map((props) => <StopButton key={props.index} {...props} />)}
    </li>;
}

/** The ground route's numbered handles; the list camera and simulation use the same stops and actions. */
export function WorldRoute({ path, step, labels, onStep, pathTitle, stations, simulation = false }: RouteProps) {
    const bus = useContext(StageBusContext);
    const subscribe = useCallback((notify: () => void) => bus?.onPlacement(notify) ?? (() => {}), [bus]);
    const placement = useSyncExternalStore(subscribe, () => bus?.placement ?? null, () => null);
    const projected = bus !== null && !simulation;
    const copy = useCopyText();
    const last = path.stops.length - 1;
    const at = Math.min(Math.max(step, 0), Math.max(0, last));
    const mermaid = pathMermaid(path, labels);
    const words = labels.surface;
    const stops = path.stops.map((stop, index) => ({ stop, index, active: index === at, onStep, title: stations?.get(stop.id)?.path }));
    const groups = new Map<number, StopProps[]>();
    if (projected && placement) {
        for (const item of stops) {
            const slot = bus.displaySlotOf(`st:${item.stop.id}`);
            if (slot < 0) continue;
            const group = groups.get(slot);
            if (group) group.push(item); else groups.set(slot, [item]);
        }
    }
    const controls = <>
        <strong>{pathTitle || words.pathTitle}</strong>
        <StepControls at={at} last={last} labels={labels} onStep={onStep} simulation={simulation} />
        <Action onClick={() => void copy.copy(mermaid)}>{labels.copyMermaid}</Action>
        <CopiedNote status={copy.status} labels={labels} />
        <CopyFallback status={copy.status} text={mermaid} label={labels.copyMermaid} labels={labels} />
    </>;
    return <section data-testid="kg-path" aria-label={words.pathTitle}
        style={projected ? { position: 'absolute', inset: 0, pointerEvents: 'none' } : { padding: 8, minWidth: 0 }}>
        {projected ? <details style={{ position: 'absolute', bottom: 8, left: 8, pointerEvents: 'auto', zIndex: 2,
            maxWidth: 'calc(100% - 16px)', background: cssVar('panel') }}>
            <summary>{words.path.journey}</summary>{controls}
        </details> : <><h2>{words.path.journey}</h2>{controls}</>}
        {last < 0 ? <p>{words.pathEmpty}</p> :
            <ol aria-label={words.path.stops} style={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: 4, margin: 0, padding: 0 }}>
                {projected ? Array.from(groups, ([slot, items]) => <ProjectedStops key={slot} stops={items} />)
                    : stops.map((props) => <li key={props.index}><StopButton {...props} /></li>)}
            </ol>}
    </section>;
}
