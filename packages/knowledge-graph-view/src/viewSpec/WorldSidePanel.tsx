import { Icon } from '@builderforce/design-system/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { readRaw, remember, SHELL_KEYS } from './shellStorage';
import type { AgentWorldCopy } from './agentWorldTypes';
import { usePanelWidth } from './usePanelWidth';

/**
 * How wide a drag may make the drawer: an object panel (wide) keeps 380px for its page and 120px of world beside it (mockup 3380);
 * a tab panel keeps 200px and the 28px strip. Never narrower than the floor, even on a stage too small for both.
 */
export function clampDrawerWidth(width: number, available: number, wide: boolean): number {
    const [floor, margin] = wide ? [380, 120] : [200, 28];
    return Math.round(Math.max(Math.min(width, available - margin), Math.min(floor, available)));
}

type DrawerWidths = { regular?: number; wide?: number };

/** The remembered widths; anything that is not a positive number is dropped (the CSS default stands). */
export function readDrawerWidths(): DrawerWidths {
    const raw = readRaw(SHELL_KEYS.drawerWidths, 'local');
    if (!raw) return {};
    try {
        const parsed: unknown = JSON.parse(raw);
        const out: DrawerWidths = {};
        for (const key of ['regular', 'wide'] as const) {
            const value = (parsed as Record<string, unknown> | null)?.[key];
            if (typeof value === 'number' && Number.isFinite(value) && value > 0) out[key] = value;
        }
        return out;
    } catch (error) {
        console.warn('Invalid Agent World drawer widths', error);
        // error-logging: a corrupt stored width only loses the remembered size; the drawer opens at its default width
        return {};
    }
}

export function WorldSidePanel({ copy, open, wide, full = false, onToggle, children }: {
    copy: AgentWorldCopy;
    open: boolean;
    wide: boolean;
    /** The whole width of the World: no edge to drag. */
    full?: boolean;
    onToggle(): void;
    children: ReactNode;
}) {
    const drawer = useRef<HTMLDivElement>(null);
    usePanelWidth(drawer, open);
    const [widths, setWidths] = useState<DrawerWidths>(readDrawerWidths);
    const [resizing, setResizing] = useState(false);
    // The dragged width is the person's: it is kept for the next object they open, and the next visit.
    useEffect(() => remember(SHELL_KEYS.drawerWidths, JSON.stringify(widths), 'local'), [widths]);
    const widthKey = wide ? 'wide' : 'regular';
    const resize = (width: number) => {
        // An unmeasured stage (not laid out yet) falls back to the window, as the mockup clamps to it.
        const available = drawer.current?.parentElement?.clientWidth || (typeof window === 'undefined' ? width : window.innerWidth);
        setWidths(previous => ({ ...previous, [widthKey]: clampDrawerWidth(width, available, !!wide) }));
    };
    const endResize = () => setResizing(false);
    return (
        <div ref={drawer} className="aw-drawer" style={open && !full && widths[widthKey] ? { width: widths[widthKey] } : undefined} data-open={open} data-wide={wide || undefined} data-full={open && full || undefined} data-resizing={resizing || undefined} data-testid="agent-world-drawer">
            {!open && <button
                type="button"
                className="aw-chevron"
                aria-expanded={open}
                aria-label={open ? copy.closePanel : copy.openPanel}
                data-testid="agent-world-chevron"
                onClick={onToggle}
            >
                <Icon name="chevron-right" size={14} />
            </button>}
            {open ? (
                <div className="aw-drawer__body">
                    {children}
                    <div role="separator" hidden={full} tabIndex={0} aria-label={copy.resize} title={copy.resize} aria-orientation="vertical" className="aw-resizer" data-testid="agent-world-resizer"
                        aria-valuenow={widths[widthKey] ?? (wide ? 656 : 400)}
                        onPointerDown={event => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); setResizing(true); }}
                        onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId) && drawer.current) resize(event.clientX - drawer.current.getBoundingClientRect().left); }}
                        onPointerUp={endResize} onPointerCancel={endResize} onLostPointerCapture={endResize}
                        onDoubleClick={() => setWidths(previous => ({ ...previous, [widthKey]: undefined }))}
                        onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); resize((drawer.current?.offsetWidth ?? 400) + (event.key === 'ArrowLeft' ? -24 : 24)); } }} />
                </div>
            ) : null}
        </div>
    );
}
