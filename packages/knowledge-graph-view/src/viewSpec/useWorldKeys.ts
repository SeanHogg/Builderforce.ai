/**
 * The shell's keys (mockup M:4490-4505). `/` opens the search, `[` toggles the panel and `]` shows Selected. Esc follows the mockup's order
 * exactly, one step per key:
 *  1. before the stage (`escapeStep`, capture phase): what covers the whole World and a dialog or popup's own listener, the full
 *     view, the coach, the object a person is inside, the
 *     panel (when focus is inside it), Walk, then the ask opened in the world (folded; also from its own answer box);
 *  2. what is in hand (the pen, a connection: a `mode` of the Escape stack), then the stage's own (its Esc listener): the pick, the
 *     floor, the building;
 *  3. after the stage (`afterStageEscape`, only when the stage left the key unhandled): the HQ piece a person is inside, the
 *     panel someone opened (from wherever focus is, the prompt too), the chat focus, the blueprint, another view back to the city.
 */
import { useEffect, useRef } from 'react';
import { defaultIsTypingTarget as isTyping, escapeLayerOver } from '@builderforce/stage3d/kit';

/** Opens the World's search in every host, unless someone is typing or a menu or dialog is open. */
const SEARCH_KEY = '/';

/** The dialogs and popups that take their own Esc first. */
const OWN_ESC = '.aw-objfull, .aw-pop[open], .aw-srcpop:not([hidden]), .aw-rd-page:focus-within';
const DRAWER = '[data-testid="agent-world-drawer"]';
/** The object panel's full screen, portalled to <body> (outside the shell's DOM), which takes its own Esc too. */
const PORTALLED_OWN_ESC = 'body > .aw-objfull';
/** The stage host's box (`StageBody`): its own Esc listener runs in the same dispatch. */
const STAGE_HOST = '[data-stage-host]';
/** An in-world ask card (over its agent, or the shell's overlay). */
const ASK_CARD = '.aw-askov, .aw-ask-overlay';
const inAsk = (target: EventTarget | null): boolean => target instanceof Element && !!target.closest(ASK_CARD);
/** An open menu, popover or dialog anywhere on the page. Some close on Esc without claiming the key, so it is looked for before they do. */
const POPUP = '[aria-haspopup][aria-expanded="true"], [aria-modal="true"]';
const popupOpen = (): boolean => [...document.querySelectorAll(POPUP)].some((el) => el.checkVisibility?.() ?? true);
/** A writing box beside the stage (the prompt), which has no use for Esc of its own. A one-line field and a box in the panel or a dialog keep theirs. */
const inPrompt = (target: EventTarget | null): boolean =>
    isTyping(target) && !(target instanceof HTMLInputElement || target instanceof HTMLSelectElement) && !(target as Element).closest('.aw-stage, [role="dialog"], .monaco-editor');

export interface WorldKeySteps {
    /** Finds an element in the shell's DOM (its section and the host header's mount). */
    find(selector: string): HTMLElement | null;
    coachOpen: boolean;
    closeCoach(): void;
    fullView: boolean;
    closeFull(): void;
    drawerOpen: boolean;
    closeDrawer(): void;
    /** Someone opened the panel: Esc closes it from anywhere. One open from the start closes only from inside it. */
    panelOpened?: (() => boolean) | undefined;
    /** One step out of the object a person is inside; absent outside. */
    leaveObject?: (() => void) | undefined;
    /** One step out of the HQ piece a person is inside, after the pick is let go; absent outside every piece. */
    leavePiece?: (() => void) | undefined;
    walking(): boolean;
    stopWalking(): void;
    /** Folds the ask opened in the world (mockup `collapseAsk`); null/absent with none open. */
    foldAsk?: (() => void) | null | undefined;
    focus: { clear(): void } | null;
    toggleDrawer(): void;
    showSelected(): void;
    /** Opens the World's search; absent while the World is covered. */
    openSearch?: (() => void) | undefined;
    /** Closes the blueprint on the ground (mockup `setDiagram('')`); absent with none. */
    closeDiagram?: (() => unknown) | undefined;
    /** Back to the city from another view (mockup `setView('world')`); absent at the city. */
    leaveView?: (() => unknown) | undefined;
}

/** The steps before the stage's: true when the shell handled the key. Pure over its inputs, so the chain is testable. */
export function escapeStep(steps: WorldKeySteps, active: Element | null = document.activeElement): boolean {
    if (steps.find(OWN_ESC) || document.querySelector(PORTALLED_OWN_ESC)) return false;
    if (steps.fullView) { steps.closeFull(); return true; }
    if (steps.coachOpen) { steps.closeCoach(); return true; }
    // Inside an object the panel is its own, so Esc steps out of the object rather than closing the panel over it.
    if (steps.leaveObject) { steps.leaveObject(); return true; }
    if (steps.drawerOpen && active && steps.find(DRAWER)?.contains(active)) { (steps.leavePiece ?? steps.closeDrawer)(); return true; }
    if (steps.walking()) { steps.stopWalking(); return true; }
    // The mockup's Esc chain opens with the open ask (`if (ui.askOpen.size) collapseAsk()`), before the pick and the floor.
    if (steps.foldAsk) { steps.foldAsk(); return true; }
    return false;
}

/** The steps after the stage's (it had no pick, floor or building to leave): the HQ piece, the opened panel, the chat focus, the blueprint, the view. */
export function afterStageEscape(steps: Pick<WorldKeySteps, 'focus' | 'closeDiagram' | 'leaveView' | 'leavePiece'> & { closePanel?: (() => void) | undefined }): boolean {
    if (steps.leavePiece) { steps.leavePiece(); return true; }
    if (steps.closePanel) { steps.closePanel(); return true; }
    if (steps.focus) { steps.focus.clear(); return true; }
    if (steps.closeDiagram) { steps.closeDiagram(); return true; }
    if (steps.leaveView) { steps.leaveView(); return true; }
    return false;
}

export function useWorldKeys(interactive: boolean, steps: WorldKeySteps): void {
    const latest = useRef(steps);
    latest.current = steps;
    useEffect(() => {
        if (!interactive) return undefined;
        const modified = (event: KeyboardEvent) => event.metaKey || event.ctrlKey || event.altKey;
        const blocked = (event: KeyboardEvent) => modified(event) || isTyping(event.target);
        let hadPopup = false;
        const onKey = (event: KeyboardEvent) => {
            hadPopup = event.key === 'Escape' && popupOpen();
            if (event.defaultPrevented) return;
            // Esc in the open ask's own answer box folds the card (mockup M:4490), though it is a typing target.
            if (event.key === 'Escape' && inAsk(event.target) && latest.current.foldAsk) { latest.current.foldAsk(); event.preventDefault(); event.stopPropagation(); return; }
            if (blocked(event)) return;
            if (event.key === 'Escape') {
                // What the host has over the whole World (a slide-out, a question) closes first; its own listener runs after this one.
                if (!escapeLayerOver() && escapeStep(latest.current)) { event.preventDefault(); event.stopPropagation(); }
                return;
            }
            if (event.key === SEARCH_KEY) {
                const { openSearch } = latest.current;
                if (!openSearch || event.repeat || event.isComposing || popupOpen()) return;
                // Prevented, so the key does not end up in the field it opens.
                event.preventDefault();
                openSearch();
                return;
            }
            if (event.key !== '[' && event.key !== ']') return;
            event.preventDefault();
            if (event.repeat || event.isComposing) return;
            if (event.key === '[') latest.current.toggleDrawer();
            else latest.current.showSelected();
        };
        // After the dispatch: the stage's listener (registered whenever its lazy chunk mounted) has had the key by then,
        // and a key it handled is prevented. With no stage drawn there is nothing to wait for.
        let pending: ReturnType<typeof setTimeout> | null = null;
        const onAfter = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented || modified(event) || latest.current.find(OWN_ESC)) return;
            const typing = isTyping(event.target);
            const panel = latest.current.drawerOpen && !!latest.current.panelOpened?.() && !hadPopup && !event.isComposing && (!typing || inPrompt(event.target));
            if (typing && !panel) return;
            const step = () => {
                const closePanel = panel ? latest.current.closeDrawer : undefined;
                return afterStageEscape(typing ? { focus: null, closePanel } : { ...latest.current, closePanel });
            };
            // No stage: the step runs in this dispatch, so a handled key is marked handled like the steps before the stage.
            // The panel's always waits: a layer of the host may still take the key.
            if (!panel && !latest.current.find(STAGE_HOST)) { if (step()) event.preventDefault(); return; }
            if (pending !== null) clearTimeout(pending);
            pending = setTimeout(() => { pending = null; if (!event.defaultPrevented) step(); }, 0);
        };
        // Capture: the shell's first steps are taken before the stage's own, which skips a prevented key.
        window.addEventListener('keydown', onKey, true);
        window.addEventListener('keydown', onAfter);
        return () => {
            window.removeEventListener('keydown', onKey, true);
            window.removeEventListener('keydown', onAfter);
            if (pending !== null) clearTimeout(pending);
        };
    }, [interactive]);
}
