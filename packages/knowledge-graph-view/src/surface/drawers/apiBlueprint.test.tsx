// @vitest-environment jsdom
/** The API drawer's "Lay it out as a blueprint" (mockup M:3867): in the world it lays the OpenAPI diagram on the ground. */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import { surfaceFixture } from '../../testing';
import { WorldGraphContext, type WorldGraph } from '../../viewSpec/worldGraph';
import { useSurface } from '../useSurface';
import { ApiPanel } from './ApiPanel';

const graph = surfaceFixture();

function Harness() {
    const surface = useSurface(graph, null);
    return <ApiPanel graph={graph} labels={L} surface={surface} onShow={vi.fn()} onCompose={vi.fn()} onClose={vi.fn()} onCamera={vi.fn()} />;
}

describe('ApiPanel in the world', () => {
    it('regression: "Lay it out as a blueprint" opens the OpenAPI diagram through the shell (the stage\'s blueprint store)', () => {
        const showDiagram = vi.fn(() => true);
        render(<WorldGraphContext.Provider value={{ showDiagram } as unknown as WorldGraph}><Harness /></WorldGraphContext.Provider>);
        fireEvent.click(screen.getByTestId('kg-api-blueprint'));
        expect(screen.getByTestId('kg-api-blueprint').textContent).toBe(L.surface.api.layBlueprint);
        expect(showDiagram).toHaveBeenCalledWith('openapi');
    });

    it('outside the world there is no ground to lay it on, so no button', () => {
        render(<Harness />);
        expect(screen.queryByTestId('kg-api-blueprint')).toBeNull();
    });
});
