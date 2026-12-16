import { describe, expect, it } from 'vitest';
import { WORLD_LAYERS, layersFor, type WorldLayer } from './worldLayers';

describe('the world layer registry', () => {
    it('has unique ids, a known scope and a component per entry', () => {
        expect(new Set(WORLD_LAYERS.map((layer) => layer.id)).size).toBe(WORLD_LAYERS.length);
        for (const layer of WORLD_LAYERS) {
            expect(['world', 'stage']).toContain(layer.scope);
            expect(typeof layer.Component).toBe('function');
        }
    });

    it('mounts every layer at the world level and only the stage-wide ones elsewhere, in registry order', () => {
        const Nothing = () => null;
        const layers: WorldLayer[] = [
            { id: 'a', scope: 'world', Component: Nothing },
            { id: 'b', scope: 'stage', Component: Nothing },
            { id: 'c', scope: 'world', Component: Nothing },
        ];
        expect(layersFor(true, layers).map((layer) => layer.id)).toEqual(['a', 'b', 'c']);
        expect(layersFor(false, layers).map((layer) => layer.id)).toEqual(['b']);
    });

    it('regression: the workspace landmarks stay world-only and the crowd keeps its anchors in every view', () => {
        expect(layersFor(true).map((layer) => layer.id)).toEqual(['workspace-site', 'agent-crowd']);
        expect(layersFor(false).map((layer) => layer.id)).toEqual(['agent-crowd']);
    });
});
