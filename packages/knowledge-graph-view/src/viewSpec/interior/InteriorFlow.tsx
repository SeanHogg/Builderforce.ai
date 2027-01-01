/** What passes through an object, a step at a time: the same diagram the World draws, as a list. Play walks it. */
import { Icon } from '@builderforce/design-system/react';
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
            <button type="button" className="aw-btn" aria-pressed={playing} onClick={() => actions.play(!playing)}>
                <Icon name={playing ? 'stop' : 'play'} size={14} /><span>{playing ? copy.stop : copy.play}</span></button>
            {step === null ? null : <span role="status">{fillTemplate(copy.insideStep, { n: step + 1, total: edges.length })}</span>}
        </div>
        <ol className="aw-inside__list">{edges.map((edge, index) => {
            const open = index === step;
            const subject = open ? subjectOfStep(level.diagram, index) : null;
            const part = partOf(level.allParts, subject?.partId ?? null);
            const objectId = part ? undefined : subject?.objectId;
            return <li key={index} data-step={index} data-measured={edge.measured} {...(open ? { 'aria-current': 'step' as const } : {})}>
                <button type="button" className="aw-inside__pick" aria-expanded={open} onClick={() => actions.step(open ? null : index)}>
                    <span className="aw-inside__number" aria-hidden="true">{index + 1}</span>
                    <span className="aw-inside__name">{nameOf.get(edge.from)} → {nameOf.get(edge.to)}</span>
                    <small>{edge.label}</small>
                </button>
                {part ? <PartDetail copy={copy} source={source} level={level} actions={actions} part={part} /> : null}
                {objectId !== undefined ? <div className="aw-inside__detail aw-inside__acts">
                    <button type="button" className="aw-btn" onClick={() => actions.openObject(objectId)}>
                        <Icon name="external-link" size={14} /><span>{copy.actOpen}</span></button>
                    {actions.canEnterObject(objectId) ? <button type="button" className="aw-btn" onClick={() => actions.enterObject(objectId)}>
                        <Icon name="enter" size={14} /><span>{copy.actEnter}</span></button> : null}
                </div> : null}
            </li>;
        })}</ol>
        {edges.some((edge) => !edge.measured) ? <p className="aw-inside__note">{copy.insideFlowKey}</p> : null}
    </>;
}
