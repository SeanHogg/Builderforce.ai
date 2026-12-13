// @vitest-environment jsdom
/** The Changes sheet: grouped rows, the empty state, "Show in the picture" and the keep-current card. */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import { surfaceFixture } from '../../testing';
import type { PanelProps } from '../registry';
import { ChangesPanel } from './ChangesPanel';
import { ChangesPanelContext, type ChangesPanelData } from './changesContext';
import type { WorkingChangeSet } from './types';

const graph = surfaceFixture();
const set: WorkingChangeSet = {
    files: [
        { path: 'web/main.tsx', status: 'modified', added: 3, removed: 1 },
        { path: 'web/page.tsx', status: 'added', added: 4, removed: 0 },
        { path: 'api/routes.ts', status: 'deleted', added: 0, removed: 9 },
    ],
    running: false, writes: 3, origin: 'workingTree',
};
const port = { current: () => set, subscribe: () => () => undefined };

function mount(data: Partial<ChangesPanelData> | null, onShow = vi.fn()) {
    const value: ChangesPanelData | null = data && { port, set, rootId: graph.scope.rootId, reviewed: false, lights: 'lit', onUpdateReview: undefined, ...data };
    render(
        <ChangesPanelContext.Provider value={value}>
            <ChangesPanel {...({ graph, labels: L, onShow } as unknown as PanelProps)} />
        </ChangesPanelContext.Provider>,
    );
    return onShow;
}

describe('ChangesPanel', () => {
    it('regression: says the edited shapes are lit only while they are, and why not while a comparison is open or the camera cannot paint', () => {
        mount({ lights: 'lit' });
        expect(screen.getByTestId('kg-changes-lights').textContent).toBe(L.surface.changes.lightsEdits);
    });

    it('regression: names the comparison as the reason the shapes are not lit', () => {
        mount({ lights: 'comparing' });
        expect(screen.getByTestId('kg-changes-lights').textContent).toBe(L.surface.changes.lightsClosed);
    });

    it('regression: asks for a stage camera when the one on show cannot paint', () => {
        mount({ lights: 'needStage' });
        expect(screen.getByTestId('kg-changes-lights').textContent).toBe(L.surface.changes.lightsNeedStage);
    });

    it('regression: says the picture cannot be drawn when the stage fell back, not that a 3D view is needed', () => {
        mount({ lights: 'stageFailed' });
        expect(screen.getByTestId('kg-changes-lights').textContent).toBe(L.surface.changes.lightsStageFailed);
    });

    it('says nothing about lit shapes beside the empty state', () => {
        mount({ set: { ...set, files: [] } });
        expect(screen.queryByTestId('kg-changes-lights')).toBeNull();
    });

    it('regression: draws nothing outside a view with a changes port', () => {
        mount(null);
        expect(screen.queryByTestId('kg-changes-panel')).toBeNull();
    });

    it('groups the files by folder and says the run is finished', () => {
        mount({});
        expect(screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual(['api/', 'web/']);
        expect(screen.getAllByTestId('kg-change-row')).toHaveLength(3);
        expect(screen.getByTestId('kg-changes-state').textContent).toBe(L.surface.changes.finished);
    });

    it('says nothing is written when the set is empty', () => {
        mount({ set: { ...set, files: [] } });
        expect(screen.getByTestId('kg-changes-empty').textContent).toBe(L.surface.changes.empty);
    });

    it('shows an open file in the picture by its graph ref', () => {
        const onShow = mount({});
        const row = screen.getAllByTestId('kg-change-row').find((r) => r.getAttribute('data-path') === 'web/main.tsx')!;
        fireEvent.click(within(row).getAllByRole('button')[0]!);
        fireEvent.click(row.querySelector('[data-action="show"]')!);
        expect(onShow).toHaveBeenCalledWith([`src:${graph.scope.rootId}::web/main.tsx`]);
    });

    it('offers the review update only when the graph was reviewed and the host can review', () => {
        const update = vi.fn();
        mount({ reviewed: true, onUpdateReview: update });
        fireEvent.click(screen.getByRole('button', { name: /Update review/ }));
        expect(update).toHaveBeenCalledOnce();
    });

    it('has no review card for a graph that was never reviewed', () => {
        mount({ reviewed: false, onUpdateReview: vi.fn() });
        expect(screen.queryByTestId('kg-changes-keep')).toBeNull();
    });
});
