/**
 * Test helpers for the controls the scene overlay and the Act rail own: the View group (a
 * segmented radio group), the lenses (which live in the question pills and the More questions
 * menu: there is no lens row) and the Act rail's collapsed Details section. They read the DOM
 * directly rather than through role queries, which are slow over a whole view. Not a test file
 * and not exported from the package. Like `testing.ts` it imports no testing library (this
 * module is not a test file, so the package graph would count it as a runtime import): the
 * suite injects `fireEvent`.
 */

import type { KnowledgeGraphLabels } from './labels';
import { allQuestionsLabel, PRIMARY_QUESTIONS, questionForLens, type QuestionId } from './surface/questions';
import type { LensId } from './types';

/** The slice of testing-library the helpers use. */
export interface PickDeps {
    fireEvent: {
        click(element: Element): unknown;
        keyDown(element: Element, init: { key: string }): unknown;
    };
}

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];

/** Switches the camera (the View group is an `IconBar`: one icon button per camera, named by its aria-label). */
export function pickCamera({ fireEvent }: PickDeps, name: string): void {
    const button = all('[role="group"][aria-label="View"] button[data-seg]').find((b) => b.getAttribute('aria-label') === name);
    if (!button) throw new Error(`no camera named ${name}`);
    fireEvent.click(button);
}

const cameraButtons = (): HTMLElement[] => all('[role="group"][aria-label="View"] button[data-seg]');

/** The camera buttons' names, in the order the switcher shows them. */
export const cameraNames = (): string[] => cameraButtons().map((b) => b.getAttribute('aria-label') ?? '');

/** Whether the named camera is the one picked (its `IconBar` item is pressed). Throws when the switcher has no such camera. */
export function cameraIsPicked(name: string): boolean {
    const button = cameraButtons().find((b) => b.getAttribute('aria-label') === name);
    if (!button) throw new Error(`no camera named ${name}`);
    return button.getAttribute('aria-pressed') === 'true';
}

/** The ask input (a `type=search` box): the header's search icon button reveals it (where the header does not wrap). Returns the input. */
export function openSearch({ fireEvent }: PickDeps, labels: KnowledgeGraphLabels): HTMLInputElement {
    const boxNow = () => document.querySelector<HTMLInputElement>(`input[type="search"][aria-label="${labels.searchLabel}"]`);
    if (!boxNow()) {
        const button = document.querySelector<HTMLElement>('[data-testid="kg-search-button"]');
        if (button) fireEvent.click(button);
    }
    const box = boxNow();
    if (!box) throw new Error('the search box is not on screen');
    return box;
}

/** Opens the drawer on its Act tab (the Act tab of the always-present Answer column) and returns the drawer. */
export function openAct({ fireEvent }: PickDeps): HTMLElement {
    const hasAct = () => document.querySelector('[data-testid="kg-drawer"] [role="tabpanel"][aria-labelledby="kg-drawer-tab-act"]') !== null;
    if (!hasAct()) {
        const actTab = document.querySelector<HTMLElement>('[data-testid="kg-drawer"] [role="tab"][data-tab="act"]');
        if (actTab) fireEvent.click(actTab);
    }
    const drawer = document.querySelector<HTMLElement>('[data-testid="kg-drawer"]');
    if (!drawer) throw new Error('the drawer did not open');
    return drawer;
}

/** Opens the drawer on Act and then its Details section (Insights and the Lens panel), so the contents are visible to role queries. */
export function openDetails(deps: PickDeps): void {
    openAct(deps);
    const toggle = document.querySelector<HTMLElement>('[data-testid="kg-act-details-toggle"]');
    if (!toggle) throw new Error('the Act rail has no Details section');
    if (toggle.getAttribute('aria-expanded') !== 'true') deps.fireEvent.click(toggle);
}

const menu = () => document.querySelector<HTMLElement>('[role="menu"]');

/** The All questions trigger: it reads "All 13 questions", or the picked question's name while one under it is active. */
function moreTrigger(labels: KnowledgeGraphLabels): HTMLElement {
    const names = new Set<string>([allQuestionsLabel(labels), ...Object.values(labels.surface.questions), ...Object.values(labels.lenses)]);
    // The trigger is named by its aria-label: its visible words ("All 13 questions", or the picked question's name while one under it is active).
    const found = all('button[aria-haspopup="menu"]').find((b) => names.has((b.getAttribute('aria-label') ?? '').trim()));
    if (!found) throw new Error('the More questions menu is not on screen');
    return found;
}

function openMore({ fireEvent }: PickDeps, labels: KnowledgeGraphLabels): void {
    if (!menu()) fireEvent.click(moreTrigger(labels));
}

const item = (id: string) => document.querySelector<HTMLElement>(`[role="menuitem"][data-item="${id}"]`);
/** A primary question's button: an `IconBar` item in the questions group (not the cameras' group: ids could collide). */
const pill = (labels: KnowledgeGraphLabels, q: string) => document.querySelector<HTMLElement>(`[role="group"][aria-label="${labels.surface.questionsLabel}"] button[data-seg="${q}"]`);
const isPrimary = (q: ReturnType<typeof questionForLens>): q is NonNullable<typeof q> => q !== undefined && PRIMARY_QUESTIONS.some((p) => p.id === q);

/** Does what the old lens chip did: picks the lens through its question pill, or its More-menu item. */
export function pickLens(deps: PickDeps, labels: KnowledgeGraphLabels, id: LensId): void {
    const q = questionForLens(id);
    if (isPrimary(q)) {
        const el = pill(labels, q);
        if (!el) throw new Error(`no pill for question ${q}`);
        deps.fireEvent.click(el);
        return;
    }
    openMore(deps, labels);
    const target = item(q ?? `lens:${id}`);
    if (!target) throw new Error(`no menu item for lens ${id}`);
    deps.fireEvent.click(target);
}

/** Asks a question as a person does: its pill when it is a primary, else its item under All questions. */
export function pickQuestion(deps: PickDeps, labels: KnowledgeGraphLabels, id: QuestionId): void {
    const el = PRIMARY_QUESTIONS.some((p) => p.id === id) ? pill(labels, id) : (openMore(deps, labels), item(id));
    if (!el) throw new Error(`no pill or menu item for question ${id}`);
    deps.fireEvent.click(el);
}

/** Whether the lens is the one picked: its question pill is pressed, or its More item is the selected one. */
export function lensIsPicked(deps: PickDeps, labels: KnowledgeGraphLabels, id: LensId): boolean {
    const q = questionForLens(id);
    if (isPrimary(q)) return pill(labels, q)?.getAttribute('aria-pressed') === 'true';
    openMore(deps, labels);
    const picked = item(q ?? `lens:${id}`)?.getAttribute('data-selected') === 'true';
    const open = menu();
    if (open) deps.fireEvent.keyDown(open, { key: 'Escape' });
    return picked;
}
