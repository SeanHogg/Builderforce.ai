// @vitest-environment jsdom
/** In the world the Views menu's family chips ARE the diagram catalogue: the picker portals only what they do not cover. */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import type { DiagramId } from '../../surface/diagrams/catalog';
import { surfaceFixture } from '../../testing';
import { AGENT_WORLD_COPY_EN as copy } from '../../viewSpec/agentWorldCopy';
import { WorldGraphContext, type WorldGraph } from '../../viewSpec/worldGraph';
import { DiagramPicker } from './DiagramPicker';

const graph = surfaceFixture();
const t = L.surface.code;

function inWorld(active: DiagramId | null) {
    const diagrams = document.createElement('div');
    document.body.append(diagrams);
    const world = { copy, views: null, diagrams } as unknown as WorldGraph;
    const view = render(<WorldGraphContext.Provider value={world}>
        <DiagramPicker active={active} onPick={vi.fn()} graph={graph} records={[]} scope={null} stations={[]} labels={L} onOpen={vi.fn()} onScene={vi.fn()} />
    </WorldGraphContext.Provider>);
    return { diagrams, view };
}

describe('regression: DiagramPicker in the world shows the diagrams once (the chips), not the chips AND the full list', () => {
    it('draws no catalogue select, and nothing at all while no diagram is open', () => {
        const { diagrams, view } = inWorld(null);
        expect(within(diagrams).queryByRole('combobox', { name: t.diagramUml })).toBeNull();
        expect(diagrams.childElementCount).toBe(0);
        view.unmount();
        diagrams.remove();
    });

    it('with a diagram open it portals its import (what the chips do not cover), still with no catalogue', () => {
        const { diagrams, view } = inWorld('classDiagram');
        expect(within(diagrams).getByRole('button', { name: t.diagramImport })).toBeTruthy();
        expect(within(diagrams).queryByRole('combobox', { name: t.diagramUml })).toBeNull();
        view.unmount();
        diagrams.remove();
    });

    it('outside the world the catalogue select is drawn as before', () => {
        render(<DiagramPicker active={null} onPick={vi.fn()} graph={graph} records={[]} scope={null} stations={[]} labels={L} onOpen={vi.fn()} />);
        expect(screen.getByRole('combobox', { name: t.diagramUml })).toBeTruthy();
    });
});
