/** The small parts the Room designer's sections share. */

import { useState, type ReactNode } from 'react';
import { IconBar, type IconBarItem } from '@builderforce/design-system/react';
import { MAX_NAME } from './roomWords';

const bringIntoView = (answer: HTMLElement | null): void => { answer?.scrollIntoView?.({ block: 'nearest' }); };

/** What a press led to. It stands under the button that was pressed, which may be where the panel ends, so it comes into view by itself. */
export function RailAnswer({ failed = false, children }: { failed?: boolean; children: ReactNode }) {
    return <p ref={bringIntoView} className={`aw-rd-answer ${failed ? 'aw-rd-error' : 'aw-rd-status'}`} role={failed ? 'alert' : 'status'}>{children}</p>;
}

/** A name a person types: written when they leave the field or press Enter. An emptied one goes back to what it was. */
export function NameField({ label, value, onCommit }: { label: string; value: string; onCommit(name: string): void }) {
    const [draft, setDraft] = useState<string | null>(null);
    const settle = () => {
        const next = draft?.trim();
        setDraft(null);
        if (next && next !== value) onCommit(next);
    };
    return <input className="aw-rd-name" type="text" maxLength={MAX_NAME} aria-label={label} value={draft ?? value}
        onChange={(event) => setDraft(event.target.value)} onBlur={settle}
        onKeyDown={(event) => { if (event.key === 'Enter') settle(); }} />;
}

/** One on/off choice, as an icon. */
export function IconToggle({ item, on, onToggle }: { item: Omit<IconBarItem, 'id'>; on: boolean; onToggle(): void }) {
    return <IconBar className="aw-rd-icons" mode="toggle" label={item.label} items={[{ ...item, id: 'on' }]} value={on ? 'on' : null} onPick={onToggle} />;
}

/** An icon that does one thing. */
export type RailAction = IconBarItem & { run(): void };

/** What can be done here, as icons; nothing at all when there is nothing. */
export function RailActions({ label, actions }: { label: string; actions: readonly RailAction[] }) {
    if (!actions.length) return null;
    return <IconBar className="aw-rd-icons" mode="actions" label={label} items={actions} value={null} />;
}
