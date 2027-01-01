/** The rules an object is held to: what each says now, the part it is about, and the way to fix it. */
import { Icon, IconBar, type IconName } from '@builderforce/design-system/react';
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
        <IconBar mode="actions" label={copy.insideChecks} value={null}
            items={[{ id: 'again', label: copy.insideCheckAgain, icon: 'refresh', disabled: busy, run: actions.recheck }]} />
        {level.checks.length ? <ul className="aw-inside__list">{level.checks.map((check) => {
            const says = verdict(check);
            const part = partOf(level.allParts, check.partId ?? null);
            const name = part ? words(part.name) : '';
            const fixName = fillTemplate(copy.insideFixPart, { name }), aboutName = fillTemplate(copy.insideAbout, { name });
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
                {part ? <IconBar mode="actions" label={words(check.label)} value={null} items={[
                    ...(edit ? [{ id: 'fix', label: copy.insideFix, name: fixName, title: fixName, icon: 'edit', run: fix }] : []),
                    { id: 'about', label: name, name: aboutName, title: aboutName, icon: 'chevron-right', run: () => actions.reveal(part.id) },
                ]} /> : null}
            </li>;
        })}</ul> : <p className="aw-empty">{copy.insideNoChecks}</p>}
    </>;
}
