import { describe, expect, it } from 'vitest';
import { WORLD_LAYERS, layersFor, type WorldLayer } from './worldLayers';
import { HqAndLots } from './hq/HqAndLots';
import { WorldLandmarks } from './landmarks';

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

    it('regression: the HQ, board, kiosks and lots replace the old workspace-site layer, world-only and drawn first (WP-C2)', () => {
        expect(WORLD_LAYERS.some((layer) => layer.id === 'workspace-site')).toBe(false);
        const hq = WORLD_LAYERS.filter((layer) => layer.id === 'hq-and-lots');
        expect(hq).toHaveLength(1);
        expect(hq[0]!.scope).toBe('world');
        expect(hq[0]!.Component).toBe(HqAndLots);
        expect(WORLD_LAYERS[0]!.id).toBe('hq-and-lots');
        expect(layersFor(false).some((layer) => layer.id === 'hq-and-lots')).toBe(false);
    });

    it('regression: the workspace landmarks stay world-only and the crowd keeps its anchors in every view', () => {
        expect(layersFor(true).map((layer) => layer.id)).toEqual(['hq-and-lots', 'agent-crowd', 'agent-figures', 'agent-effects', 'interaction']);
        expect(layersFor(false).map((layer) => layer.id)).toEqual(['agent-crowd', 'agent-figures', 'agent-effects', 'interaction']);
    });

    it('regression: the place landmarks are registered once, at world scope only (WP-C1)', () => {
        const landmarks = WORLD_LAYERS.filter((layer) => layer.id === 'landmarks');
        expect(landmarks).toHaveLength(1);
        expect(landmarks[0]!.scope).toBe('world');
        expect(landmarks[0]!.Component).toBe(WorldLandmarks);
        expect(layersFor(true).some((layer) => layer.id === 'landmarks')).toBe(true);
        expect(layersFor(false).some((layer) => layer.id === 'landmarks')).toBe(false);
    });

    it('regression: the jointed figures and their effects are registered once, on every placement (WP-E)', () => {
        for (const id of ['agent-figures', 'agent-effects']) {
            expect(WORLD_LAYERS.filter((layer) => layer.id === id)).toHaveLength(1);
            expect(layersFor(false).some((layer) => layer.id === id)).toBe(true);
        }
    });
});
