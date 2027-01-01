// @vitest-environment jsdom
/**
 * The World's toolbar and camera rail to the mockup (M:596-625): ONE compact HUD row over the stage — the questions, "All {count}
 * questions ▾", "Colour: None ▾", "Height: Layers ▾", Look / Walk / Design (the needs-you pill stands in the header) — present before any knowledge
 * view publishes (disabled with why), and ONE top-right camera rail (compass, −, the zoom track, +, reset, Flat, ?) on every host.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { KnowledgeGraphView } from '../KnowledgeGraphView';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import { StageFactoryContext } from '../stage/host/StageFactoryContext';
import { createNoopStage } from '../stage/renderer';
import { showsHeightPicker } from '../surface/HeightPicker';
import { moreTrigger, questionSegItem } from '../surface/QuestionBar';
import { allQuestionsLabel, chipLabel, PRIMARY_QUESTIONS } from '../surface/questions';
import { fixtureSource, surfaceFixture } from '../testing';
import { fillTemplate } from '../template';
import { AgentWorldSurface } from './AgentWorldSurface';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { pendingHudWords, WorldHudPending } from './WorldHudPending';

afterEach(() => sessionStorage.clear());

/** The mockup's rail, top to bottom (M:617-625). */
const RAIL_ORDER = ['north', 'out', 'track', 'in', 'reset', 'flat', 'help'];

const railOrder = (rail: HTMLElement) => [...rail.querySelectorAll<HTMLElement>('button, [role="slider"]')].map(el => el.dataset.nav ?? (el.getAttribute('role') === 'slider' ? 'track' : '?'));

/** An icon-row item stays focusable while off (`aria-disabled`); a menu trigger is natively disabled. */
const isOff = (button: HTMLButtonElement) => button.disabled || button.getAttribute('aria-disabled') === 'true';

/** A host stage that never publishes a knowledge view, only a note of its own. */
function NoProjectNote() {
    return <p role="status">no project</p>;
}

function expectPendingRow() {
    const row = screen.getByTestId('agent-world-hud-pending');
    const questions = within(row).getByRole('group', { name: L.surface.questionsLabel });
    for (const q of PRIMARY_QUESTIONS) {
        const button = within(questions).getByRole('button', { name: chipLabel(L, q.id) }) as HTMLButtonElement;
        expect(isOff(button)).toBe(true);
        expect(button.title).toContain(copy.hudPending);
    }
    const words = pendingHudWords(L);
    for (const [control, text] of [['questions', words.all], ['colour', words.colour], ['height', words.height]] as const) {
        const button = row.querySelector<HTMLButtonElement>(`[data-pending-control="${control}"]`)!;
        expect(button.textContent).toContain(text);
        expect(isOff(button)).toBe(true);
        expect(button.title).toContain(copy.hudPending);
    }
    return row;
}

describe('the pending HUD row (unit)', () => {
    it('reads the live triggers\' words: All {count} questions, Colour: None, Height: Layers', () => {
        expect(pendingHudWords(L)).toEqual({ all: allQuestionsLabel(L), colour: 'Colour: None', height: 'Height: Layers' });
    });

    it('questionSegItem is the primary question\'s id, chip words and icon; moreTrigger draws the words and the ▾', () => {
        const item = questionSegItem(L, 'look');
        expect(item.id).toBe('look');
        expect(item.label).toBe(chipLabel(L, 'look'));
        expect(item.icon).toBeTruthy();
        const { container } = render(<span>{moreTrigger('more', 'All 13 questions')}</span>);
        expect(container.textContent).toBe('All 13 questions ▾');
    });

    it('draws every control disabled, each saying why', () => {
        render(<WorldHudPending reason="why" />);
        const row = screen.getByTestId('agent-world-hud-pending');
        const buttons = [...row.querySelectorAll('button')];
        expect(buttons).toHaveLength(PRIMARY_QUESTIONS.length + 3);
        for (const button of buttons) {
            expect(isOff(button)).toBe(true);
            expect(button.title).toContain('why');
        }
    });
});

describe('regression: the HUD row is never absent', () => {
    it('regression: an empty session shows the questions, Colour and Height (disabled, with why), then Look / Walk / Design', () => {
        render(<AgentWorldSurface />);
        const topbar = screen.getByTestId('agent-world-topbar');
        const row = expectPendingRow();
        const modes = within(topbar).getByTestId('agent-world-modes');
        expect(within(modes).getAllByRole('button')).toHaveLength(3);
        expect(row.compareDocumentPosition(modes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('regression: a stage that never publishes, under the page header, still shows the row, and the pill in the page header after where you are', () => {
        const tools = document.createElement('div');
        document.body.appendChild(tools);
        render(<AgentWorldSurface stage={<NoProjectNote />} site={{ status: 'ready' }} header={{ tools }}
            asks={[{ id: 'a1', title: 'Approve' }, { id: 'a2', title: 'Answer' }]} />);
        expect(screen.queryByTestId('agent-world-header')).toBeNull();
        const topbar = screen.getByTestId('agent-world-topbar');
        expect(topbar.closest('.aw-stage')).toBeTruthy();
        expectPendingRow();
        const needs = screen.getByTestId('agent-world-needs');
        expect(needs.getAttribute('aria-label')).toBe(fillTemplate(copy.needsYouCount, { n: 2 }));
        expect(tools.contains(needs)).toBe(true);
        expect(within(tools).getByTestId('agent-world-location').compareDocumentPosition(needs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(within(topbar).getByTestId('agent-world-modes')).toBeTruthy();
        tools.remove();
    });

    it('regression: once a reviewed project publishes, its live row replaces the pending one', async () => {
        const source = fixtureSource([surfaceFixture()]);
        render(<StageFactoryContext.Provider value={() => createNoopStage()}>
            <AgentWorldSurface stage={<KnowledgeGraphView source={source} />} />
        </StageFactoryContext.Provider>);
        await waitFor(() => expect(screen.getByTestId('agent-world-hud').querySelector('[data-testid="kg-camera-row"]')).toBeTruthy());
        expect(screen.queryByTestId('agent-world-hud-pending')).toBeNull();
    });
});

describe('regression: Height is offered over the World city', () => {
    it('regression: the city (transit) offers Height in the World, not on the classic toolbar, and never while flat', () => {
        expect(showsHeightPicker('transit', false, true)).toBe(true);
        expect(showsHeightPicker('transit', true, true)).toBe(false);
        expect(showsHeightPicker('transit', false)).toBe(false);
        expect(showsHeightPicker('3d', false)).toBe(true);
        expect(showsHeightPicker('map', false, true)).toBe(true);
    });
});

describe('regression: ONE camera rail, the mockup\'s', () => {
    const expectOneRail = () => {
        const rails = document.querySelectorAll<HTMLElement>('[data-testid="agent-world-zoomrail"]');
        expect(rails).toHaveLength(1);
        expect(railOrder(rails[0]!)).toEqual(RAIL_ORDER);
        expect(rails[0]!.closest('.aw-stage')).toBeTruthy();
        // No second camera column: the stage's own nav (rotate / tilt / zoom / top / reset / help) never draws in the World.
        expect(document.querySelector('[data-stage-nav]')).toBeNull();
    };

    it('regression: an empty session draws exactly one rail with compass, −, track, +, reset, Flat, ?', () => {
        render(<AgentWorldSurface />);
        expectOneRail();
    });

    it('regression: a stage that never publishes, under the page header, draws the same one rail', () => {
        const tools = document.createElement('div');
        document.body.appendChild(tools);
        render(<AgentWorldSurface stage={<NoProjectNote />} site={{ status: 'ready' }} header={{ tools }} />);
        expectOneRail();
        tools.remove();
    });

    it('regression: a reviewed project draws the same one rail and no stage nav column', async () => {
        const source = fixtureSource([surfaceFixture()]);
        render(<StageFactoryContext.Provider value={() => createNoopStage()}>
            <AgentWorldSurface stage={<KnowledgeGraphView source={source} />} />
        </StageFactoryContext.Provider>);
        await waitFor(() => expect(document.querySelector('[data-stage-ready="true"]')).toBeTruthy());
        expectOneRail();
    });
});
