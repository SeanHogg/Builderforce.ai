/** The rules an object is held to: what each says now, the part it is about, and the way to fix it. */
import { Icon, type IconName } from '@builderforce/design-system/react';
import type { AnatomyCheck } from '@builderforce/creation-canvas-contract';
import { fillTemplate } from '../../template';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import type { InteriorViewProps } from './InteriorPanel';
import { partOf, wordsOf } from './interiorLevel';

type Verdict = 'pass' | 'fail' | 'unknown' | 'advice';

const VERDICT_UI: Readonly<Record<Verdict, { icon: IconName; label: keyof AgentWorldCopy }>> = {
    pass: { icon: 'check', label: 'insidePass' },
    fail: { icon: 'alert', label: 'insideFail' },
    unknown: { icon: 'help', label: 'insideUnknown' },
    advice: { icon: 'info', label: 'insideAdvice' },
};

const verdict = ({ state, advisory }: AnatomyCheck): Verdict => (state === 'fail' && advisory ? 'advice' : state);

export function InteriorChecks({ copy, source, level, actions, busy, onFix }: InteriorViewProps & { busy: boolean; onFix(partId: string): void }) {
    const words = wordsOf(source);
    return <>
        <div className="aw-inside__acts">
            <button type="button" className="aw-btn" disabled={busy} onClick={actions.recheck}><Icon name="refresh" size={14} /><span>{copy.insideCheckAgain}</span></button>
        </div>
        {level.checks.length ? <ul className="aw-inside__list">{level.checks.map((check) => {
            const says = verdict(check);
            const part = partOf(level.allParts, check.partId ?? null);
            const name = part ? words(part.name) : '';
            const edit = check.state === 'fail' ? part?.edit : undefined;
            const fix = () => {
                if (!part || !edit) return;
                if ('objectId' in edit) { actions.openObject(edit.objectId); return; }
                onFix(part.id);
                actions.reveal(part.id);
            };
            return <li key={check.rule} className="aw-inside__check" data-rule={check.rule} data-verdict={says}>
                <span className="aw-inside__verdict"><Icon name={VERDICT_UI[says].icon} size={16} /><span>{copy[VERDICT_UI[says].label]}</span></span>
                <span className="aw-inside__name">{words(check.label)}</span>
                {check.detail ? <small>{words(check.detail)}</small> : null}
                {part ? <div className="aw-inside__acts">
                    {edit ? <button type="button" className="aw-btn" aria-label={fillTemplate(copy.insideFixPart, { name })} onClick={fix}>
                        <Icon name="edit" size={14} /><span>{copy.insideFix}</span></button> : null}
                    <button type="button" className="aw-btn" aria-label={fillTemplate(copy.insideAbout, { name })} onClick={() => actions.reveal(part.id)}>
                        <Icon name="chevron-right" size={14} /><span>{name}</span></button>
                </div> : null}
            </li>;
        })}</ul> : <p className="aw-empty">{copy.insideNoChecks}</p>}
    </>;
}
