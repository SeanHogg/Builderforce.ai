import { useEffect, useRef, type ReactNode } from 'react';

/**
 * A page of the Room designer (import, export): it takes the panel's place until it is closed, and its own Escape goes back. The
 * World's keys leave an Escape inside `.aw-rd-page` alone (`useWorldKeys`).
 */
export function RoomRailPage({ title, back, onClose, children }: { title: string; back: string; onClose(): void; children: ReactNode }) {
    const first = useRef<HTMLButtonElement>(null);
    useEffect(() => first.current?.focus(), []);
    return <div className="aw-rd-page aw-rd-scroll" role="dialog" aria-label={title} onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
    }}>
        <header className="aw-rd-pagehead">
            <button ref={first} type="button" className="ds-btn sm" onClick={onClose}>{back}</button>
            <h3>{title}</h3>
        </header>
        {children}
    </div>;
}
