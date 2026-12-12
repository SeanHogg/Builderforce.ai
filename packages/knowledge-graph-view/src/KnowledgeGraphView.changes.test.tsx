// @vitest-environment jsdom
/** The working-changes port (AE-G084): with a `changes` port the header shows the Changes chip and opening it shows the Changes sheet; without one there is neither. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { KnowledgeGraphView } from './KnowledgeGraphView';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from './labels';
import { fixtureSource, surfaceFixture } from './testing';
import { StageFactoryContext } from './stage/host/StageFactoryContext';
import { createNoopStage } from './stage/renderer';
import type { WorkingChangeSet, WorkingChangesPort } from './surface/changes/types';

afterEach(() => vi.restoreAllMocks());

const SET: WorkingChangeSet = {
    files: [
        { path: 'web/main.tsx', status: 'modified', added: 3, removed: 1 },
        { path: 'api/new.ts', status: 'added', added: 10, removed: 0 },
    ],
    running: true,
    writes: 2,
    origin: 'workingTree',
};

const portOf = (set: WorkingChangeSet | null = SET): WorkingChangesPort => ({ current: () => set, subscribe: () => () => undefined });

function view(element: ReactNode) {
    return (
        <StageFactoryContext.Provider value={() => createNoopStage()}>
            <div style={{ height: 700 }}>{element}</div>
        </StageFactoryContext.Provider>
    );
}

async function mount(changes?: WorkingChangesPort) {
    render(view(<KnowledgeGraphView source={fixtureSource([surfaceFixture()])} {...(changes ? { changes } : {})} />));
    await waitFor(() => expect(document.querySelector('[data-stage-host]')).toBeTruthy());
}

describe('the Changes chip and sheet', () => {
    it('regression: with a changes port the header shows the chip, and opening it renders the Changes sheet', async () => {
        await mount(portOf());
        const chip = await screen.findByTestId('kg-changes-chip');
        expect(chip.getAttribute('data-running')).toBe('true');
        expect(screen.queryByTestId('kg-changes-panel')).toBeNull();
        fireEvent.click(chip);
        const drawer = await screen.findByTestId('kg-drawer');
        expect(within(drawer).getByRole('tab', { name: L.panelChanges }).getAttribute('aria-selected')).toBe('true');
        const sheet = within(drawer).getByTestId('kg-changes-panel');
        expect(within(sheet).getAllByTestId('kg-change-row').map((r) => r.getAttribute('data-path'))).toEqual(['api/new.ts', 'web/main.tsx']);
        expect(within(sheet).getByTestId('kg-changes-state').textContent).toBe(L.surface.changes.writing);
        // A second press returns to the Act tab.
        fireEvent.click(screen.getByTestId('kg-changes-chip'));
        await waitFor(() => expect(screen.queryByTestId('kg-changes-panel')).toBeNull());
    });

    it('regression: without a changes port there is no chip and no Changes tab', async () => {
        await mount();
        await screen.findByTestId('kg-drawer');
        expect(screen.queryByTestId('kg-changes-chip')).toBeNull();
        expect(within(screen.getByTestId('kg-drawer')).queryByRole('tab', { name: L.panelChanges })).toBeNull();
    });

    it('draws no chip while the port holds nothing written', async () => {
        await mount(portOf({ files: [], running: false, writes: 0, origin: 'workingTree' }));
        await screen.findByTestId('kg-drawer');
        expect(screen.queryByTestId('kg-changes-chip')).toBeNull();
    });
});
