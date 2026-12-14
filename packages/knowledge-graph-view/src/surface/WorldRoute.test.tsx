import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { frameOf, frameProjector } from '@builderforce/stage3d/kit';
import { PLACEMENTS } from '../compute/tasks/placement';
import { buildStageModel } from '../compute/tasks/stageModel';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as labels } from '../labels';
import { StageBus, StageBusContext } from '../stage/anchor/stageBus';
import { surfaceFixture } from '../testing';
import { WorldRoute } from './WorldRoute';

describe('WorldRoute', () => {
    it('regression: projected route stops activate the same step as the simulation list', () => {
        const graph = surfaceFixture();
        const model = buildStageModel(graph);
        const task = PLACEMENTS.map(graph, model, { graph: 1, generation: model.marks.generation, camera: 'map',
            drill: null, unfolded: null, pins: [], pathId: null, viewportBand: 2, lod: 0 });
        while (!task.step()) { /* finish the worker placement */ }
        const placement = task.result();
        const stops = model.stations.stations.filter(({ id }) => {
            const slot = model.stationSlot.get(id);
            return slot !== undefined && placement.scale[slot]! > 0;
        }).slice(0, 2);
        expect(stops).toHaveLength(2);
        const bus = new StageBus();
        bus.setPlacement(placement, model.marks.keys);
        bus.frame(frameProjector(frameOf(placement, 800, 600)));
        const onStep = vi.fn();
        const props = { path: { stops: [...stops, stops[0]!], hops: [] }, step: 0, onStep, labels };
        const view = render(<StageBusContext.Provider value={bus}><WorldRoute {...props} /></StageBusContext.Provider>);
        const handle = screen.getByRole('button', { name: stops[1]!.name });
        expect(handle.closest('li')?.style.transform).toMatch(/^translate3d/);
        const visits = screen.getAllByRole('button', { name: stops[0]!.name });
        expect(visits[0]!.closest('li')).toBe(visits[1]!.closest('li'));
        fireEvent.click(visits[1]!);
        expect(onStep).toHaveBeenLastCalledWith(2);
        fireEvent.click(handle);
        expect(onStep).toHaveBeenCalledWith(1);
        view.rerender(<WorldRoute {...props} step={1} simulation />);
        expect(screen.getByRole('button', { name: stops[1]!.name }).getAttribute('aria-current')).toBe('step');
    });
});
