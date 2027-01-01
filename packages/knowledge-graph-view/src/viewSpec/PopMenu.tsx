/** One pop-up menu for the shell (project, Views, More, Colour by): a `<details>` whose body is `role="menu"`, closed by an outside click, Esc or a pick (any `role="menuitem"` row). */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useDismiss } from './useDismiss';

export interface PopMenuProps {
    /** The button's content. */
    summary: ReactNode;
    label: string;
    title?: string;
    className?: string;
    summaryClassName?: string;
    testId?: string;
    /** The body. `close` lets an item shut the menu after it acts. */
    children: (close: () => void) => ReactNode;
    /** Keep the body mounted while closed (a portal target, like the Views slot). */
    keepMounted?: boolean;
    /** What opens from inside it and stands elsewhere on the page (`useDismiss`). */
    layers?: string;
}

export function PopMenu({ summary, label, title, className, summaryClassName = 'aw-btn', testId, children, keepMounted, layers }: PopMenuProps) {
    const ref = useRef<HTMLDetailsElement>(null);
    const [open, setOpen] = useState(false);
    const close = useCallback(() => {
        const menu = ref.current;
        setOpen(false);
        // The rows are about to be hidden: a keyboard inside them goes back to the button, never to the page.
        if (menu?.contains(document.activeElement)) menu.querySelector('summary')?.focus();
        menu?.removeAttribute('open');
    }, []);
    useDismiss(ref, open, close, layers);
    // Portalled picks bubble to the DOM mount, but React routes them through the stage.
    useEffect(() => {
        const menu = ref.current;
        if (!open || !keepMounted || !menu) return;
        const pick = (event: MouseEvent) => { if (event.target instanceof Element && event.target.closest('button')) close(); };
        menu.addEventListener('click', pick);
        return () => menu.removeEventListener('click', pick);
    }, [open, keepMounted, close]);
    return (
        <details ref={ref} className={['aw-pop', className].filter(Boolean).join(' ')} data-testid={testId} onToggle={event => setOpen(event.currentTarget.open)}>
            <summary className={summaryClassName} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={title ?? label}>{summary}</summary>
            {open || keepMounted ? <div className="aw-pop__menu" role="menu" aria-label={label} onClick={(event) => { if (picksAnItem(event.target)) close(); }}>{children(close)}</div> : null}
        </details>
    );
}

/** A click on a menu row closes its menu (ONE place, after the row acted: React bubbles the row's click first); a row that opens more inside the menu opts out (`keepOpen`). */
export function picksAnItem(target: EventTarget | null): boolean {
    const item = target instanceof Element ? target.closest('[role="menuitem"]') : null;
    return !!item && !item.closest('[data-keep-open]');
}

/** A menu row: an icon, a label and an optional note on the right. A disabled row stays listed (it says why in its title). */
export function MenuItem({ icon, children, note, onClick, current, testId, disabled, title, keepOpen }: { icon?: ReactNode; children: ReactNode; note?: string; onClick: () => void; current?: boolean; testId?: string; disabled?: boolean; title?: string; keepOpen?: boolean }) {
    return (
        <button type="button" role="menuitem" className="aw-pop__item" aria-current={current || undefined} data-testid={testId} data-keep-open={keepOpen || undefined} disabled={disabled} aria-disabled={disabled || undefined} title={title} onClick={onClick}>
            {icon}<span>{children}</span>{note ? <small>{note}</small> : null}
        </button>
    );
}
