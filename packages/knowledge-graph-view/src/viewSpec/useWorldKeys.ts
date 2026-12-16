/**
 * The shell's keys (mockup 4502-4511). `[` toggles the panel and `]` shows Selected. Esc goes, in order: a dialog or popup's
 * own listener, the coach, a full view, the panel (when focus is inside it), Walk, then the chat focus. Anything else
 * (the ask, the pick, the floor, the building) is the stage's Esc, which runs after the shell's.
 */
import { useEffect, useRef } from 'react';

const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

/** The dialogs and popups that take their own Esc first. */
const OWN_ESC = '.aw-objfull, .aw-pop[open], .aw-srcpop:not([hidden])';
const DRAWER = '[data-testid="agent-world-drawer"]';

export interface WorldKeySteps {
    /** Finds an element in the shell's DOM (its section and the host header's mount). */
    find(selector: string): HTMLElement | null;
    coachOpen: boolean;
    closeCoach(): void;
    fullView: boolean;
    closeFull(): void;
    drawerOpen: boolean;
    closeDrawer(): void;
    walking(): boolean;
    stopWalking(): void;
    focus: { clear(): void } | null;
    toggleDrawer(): void;
    showSelected(): void;
}

/** One Esc step: true when the shell handled the key. Pure over its inputs, so the chain is testable on its own. */
export function escapeStep(steps: WorldKeySteps, active: Element | null = document.activeElement): boolean {
    if (steps.find(OWN_ESC)) return false;
    if (steps.coachOpen) { steps.closeCoach(); return true; }
    if (steps.fullView) { steps.closeFull(); return true; }
    if (steps.drawerOpen && active && steps.find(DRAWER)?.contains(active)) { steps.closeDrawer(); return true; }
    if (steps.walking()) { steps.stopWalking(); return true; }
    if (steps.focus) { steps.focus.clear(); return true; }
    return false;
}

export function useWorldKeys(interactive: boolean, steps: WorldKeySteps): void {
    const latest = useRef(steps);
    latest.current = steps;
    useEffect(() => {
        if (!interactive) return undefined;
        const onKey = (event: KeyboardEvent) => {
            if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
            if (event.key === 'Escape') {
                if (escapeStep(latest.current)) { event.preventDefault(); event.stopPropagation(); }
                return;
            }
            if (event.key !== '[' && event.key !== ']') return;
            event.preventDefault();
            if (event.repeat || event.isComposing) return;
            if (event.key === '[') latest.current.toggleDrawer();
            else latest.current.showSelected();
        };
        // Capture: the shell's Esc is taken before the stage's own (out of a level), which skips a prevented key.
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [interactive]);
}
