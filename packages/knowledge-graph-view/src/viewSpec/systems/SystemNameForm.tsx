/** Renaming a System, under its heading in the list: its name as it is, and Save. Escape closes it and changes nothing. */
import { useEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';

/** The longest name a System is given. */
const NAME_MAX = 120;

export interface SystemNameFormProps {
    copy: AgentWorldCopy;
    name: string;
    /** What is typed so far; null ⇒ nothing yet. */
    draft: string | null;
    onDraft: (draft: string) => void;
    /** False ⇒ the name was refused. */
    onSave: (name: string) => boolean;
    onClose: () => void;
}

export function SystemNameForm({ copy, name, draft, onDraft, onSave, onClose }: SystemNameFormProps) {
    const field = useRef<HTMLInputElement>(null);
    // A half-typed name that is shown again is not selected: the next letter would replace it.
    const fresh = useRef(draft === null);
    useEffect(() => { if (fresh.current) { field.current?.select(); field.current?.focus(); } }, []);
    const typed = draft ?? name;
    const save = (event: FormEvent) => {
        event.preventDefault();
        const next = typed.trim();
        // Without a name it keeps the one it has. Refused, the form stays open with what was typed.
        if (next && next !== name && onSave(next) === false) return;
        onClose();
    };
    const escape = (event: KeyboardEvent) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
    };
    return <form className="aw-systems__rename" onSubmit={save} onKeyDown={escape}>
        <input ref={field} type="text" value={typed} maxLength={NAME_MAX} aria-label={copy.systemNameField} onChange={(event) => onDraft(event.target.value)} />
        <button type="submit" className="ds-btn sm primary">{copy.systemNameSave}</button>
    </form>;
}
