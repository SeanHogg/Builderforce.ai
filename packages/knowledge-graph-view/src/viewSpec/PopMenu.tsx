/** One pop-up menu for the shell (project, Views, More, Colour by): a `<details>` whose body is `role="menu"`, closed by an outside click, Esc or a pick. */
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
}

export function PopMenu({ summary, label, title, className, summaryClassName = 'aw-btn', testId, children, keepMounted }: PopMenuProps) {
    const ref = useRef<HTMLDetailsElement>(null);
    const [open, setOpen] = useState(false);
    const close = useCallback(() => { setOpen(false); ref.current?.removeAttribute('open'); }, []);
    useDismiss(ref, open, close);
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
            {open || keepMounted ? <div className="aw-pop__menu" role="menu" aria-label={label}>{children(close)}</div> : null}
        </details>
    );
}

/** A menu row: an icon, a label and an optional note on the right. */
export function MenuItem({ icon, children, note, onClick, current, testId }: { icon?: ReactNode; children: ReactNode; note?: string; onClick: () => void; current?: boolean; testId?: string }) {
    return (
        <button type="button" role="menuitem" className="aw-pop__item" aria-current={current || undefined} data-testid={testId} onClick={onClick}>
            {icon}<span>{children}</span>{note ? <small>{note}</small> : null}
        </button>
    );
}
