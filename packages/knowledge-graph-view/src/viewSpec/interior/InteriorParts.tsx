/** What an object is made of: one row a part, its details and editor under the chosen one. */
import { useEffect, useRef } from 'react';
import { Icon, type IconName } from '@builderforce/design-system/react';
import type { AnatomyIcon, ObjectPart } from '@builderforce/creation-canvas-contract';
import { fillTemplate } from '../../template';
import type { InteriorViewProps } from './InteriorPanel';
import { frameOfPart, wordsOf } from './interiorLevel';

const PART_ICON: Readonly<Record<AnatomyIcon, IconName>> = {
    text: 'document', list: 'list-todo', number: 'hash', date: 'calendar', link: 'link', media: 'image', data: 'database', people: 'people',
    message: 'mail', sender: 'person', page: 'globe', step: 'chevron-right', check: 'check-square', money: 'billing', target: 'flag', connection: 'workflow',
};

type PartProps = Pick<InteriorViewProps, 'copy' | 'source' | 'level' | 'actions'> & { part: ObjectPart; focus?: boolean };

/** What a part holds, and the way to change it: its own field here, or the object it is. */
export function PartDetail({ copy, source, level, actions, part, focus = false }: PartProps) {
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        box.current?.scrollIntoView?.({ block: 'nearest' });
        if (focus) box.current?.querySelector<HTMLElement>('input, textarea, select, button')?.focus({ preventScroll: true });
    }, [focus]);
    const words = wordsOf(source);
    const name = words(part.name);
    const edit = part.edit;
    const editor = edit && 'field' in edit ? source.editor?.(level.frame.placeId, edit.field, name) ?? null : null;
    return <div ref={box} className="aw-inside__detail" role="group" aria-label={name} data-testid="agent-world-inside-detail">
        <p className="aw-inside__value">{part.detail ? words(part.detail) : copy.insideEmptyPart}</p>
        {editor}
        <div className="aw-inside__acts">
            {edit && !editor ? <button type="button" className="aw-btn" onClick={() => actions.openObject('objectId' in edit ? edit.objectId : undefined)}>
                <Icon name="external-link" size={14} /><span>{fillTemplate(copy.insideOpenObject, { name: 'objectId' in edit ? name : level.name })}</span></button> : null}
            {frameOfPart(level, part.id, source) ? <button type="button" className="aw-btn" onClick={() => actions.enterPart(part.id)}>
                <Icon name="enter" size={14} /><span>{fillTemplate(copy.insideEnterPart, { name })}</span></button> : null}
        </div>
    </div>;
}

export function InteriorParts({ copy, source, level, chosen, actions, fixing }: InteriorViewProps & { fixing: string | null }) {
    const words = wordsOf(source);
    if (!level.parts.length) return <p className="aw-empty">{copy.insideNoParts}</p>;
    return <ul className="aw-inside__list">{level.parts.map((part) => {
        const open = part.id === chosen, name = words(part.name);
        return <li key={part.id} data-part={part.id} data-filled={part.filled}>
            <div className="aw-inside__row">
                <button type="button" className="aw-inside__pick" aria-expanded={open} onClick={() => actions.choose(open ? null : part.id)}>
                    <Icon name={PART_ICON[part.icon]} size={16} />
                    <span className="aw-inside__name">{name}</span>
                    {!open && part.detail ? <small>{words(part.detail)}</small> : null}
                </button>
                {!open && frameOfPart(level, part.id, source) ? <button type="button" className="aw-btn" aria-label={fillTemplate(copy.insideEnterPart, { name })}
                    title={fillTemplate(copy.insideEnterPart, { name })} onClick={() => actions.enterPart(part.id)}><Icon name="enter" size={14} /></button> : null}
            </div>
            {open ? <PartDetail copy={copy} source={source} level={level} actions={actions} part={part} focus={fixing === part.id} /> : null}
        </li>;
    })}</ul>;
}
