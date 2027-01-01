/** What passes through an object, a step at a time: the same diagram the World draws, as a list. Play walks it. */
import { IconBar } from '@builderforce/design-system/react';
import { fillTemplate } from '../../template';
import type { InteriorViewProps } from './InteriorPanel';
import { partOf, subjectOfStep } from './interiorLevel';
import { PartDetail } from './InteriorParts';

export function InteriorFlow({ copy, source, level, step, playing, actions }: InteriorViewProps) {
    const { nodes, edges } = level.diagram;
    if (!edges.length) return <p className="aw-empty">{copy.insideNoFlow}</p>;
    const nameOf = new Map(nodes.map((node) => [node.id, node.label]));
    return <>
        <div className="aw-inside__acts">
            <IconBar mode="actions" label={copy.insideFlow} value={null}
                items={[{ id: 'play', label: playing ? copy.stop : copy.play, icon: playing ? 'stop' : 'play', pressed: playing, run: () => actions.play(!playing) }]} />
            {step === null ? null : <span role="status">{fillTemplate(copy.insideStep, { n: step + 1, total: edges.length })}</span>}
        </div>
        <ol className="aw-inside__list">{edges.map((edge, index) => {
            const open = index === step;
            const hop = `${nameOf.get(edge.from) ?? ''} → ${nameOf.get(edge.to) ?? ''}`;
            const subject = open ? subjectOfStep(level.diagram, index) : null;
            const part = partOf(level.allParts, subject?.partId ?? null);
            const objectId = part ? undefined : subject?.objectId;
            return <li key={index} data-step={index} data-measured={edge.measured} {...(open ? { 'aria-current': 'step' as const } : {})}>
                <button type="button" className="aw-inside__pick" aria-expanded={open} onClick={() => actions.step(open ? null : index)}>
                    <span className="aw-inside__number" aria-hidden="true">{index + 1}</span>
                    <span className="aw-inside__name">{hop}</span>
                    <small>{edge.label}</small>
                </button>
                {part ? <PartDetail copy={copy} source={source} level={level} actions={actions} part={part} /> : null}
                {objectId !== undefined ? <div className="aw-inside__detail">
                    <IconBar mode="actions" label={hop} value={null} items={[
                        { id: 'open', label: copy.actOpen, icon: 'external-link', run: () => actions.openObject(objectId) },
                        ...(actions.canEnterObject(objectId) ? [{ id: 'enter', label: copy.actEnter, icon: 'enter', run: () => actions.enterObject(objectId) }] : []),
                    ]} />
                </div> : null}
            </li>;
        })}</ol>
        {edges.some((edge) => !edge.measured) ? <p className="aw-inside__note">{copy.insideFlowKey}</p> : null}
    </>;
}
