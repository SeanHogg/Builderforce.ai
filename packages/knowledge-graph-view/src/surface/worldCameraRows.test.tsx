// @vitest-environment jsdom
/** The world's Views rows: the camera registry filtered once, in its order, Data listed disabled with why (mockup VIEWS). */
import { render, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import { AGENT_WORLD_COPY_EN as copy } from '../viewSpec/agentWorldCopy';
import { WorldGraphContext, type WorldGraph } from '../viewSpec/worldGraph';
import { surfaceFixture } from '../testing';
import { worldCameraRows, worldViewItems } from './CameraMenu';
import { CAMERAS } from './cameras';
import type { CameraDef, SurfaceEnv } from './registry';
import { SceneOverlay } from './SceneOverlay';

const byId = (ids: readonly string[]) => CAMERAS.filter((c) => ids.includes(c.id));

describe('worldCameraRows', () => {
    it('lists the available cameras and Data, in registry order, only the available enabled', () => {
        const rows = worldCameraRows(CAMERAS, byId(['transit', 'graph', 'list']));
        expect(rows.defs.map((c) => c.id)).toEqual(['transit', 'graph', 'data', 'list']);
        expect(rows.enabled('data')).toBe(false);
        expect(rows.enabled('graph')).toBe(true);
    });

    it('with a schema Data is an ordinary enabled row, at its registry place', () => {
        const rows = worldCameraRows(CAMERAS, byId(['transit', 'data', 'list']));
        expect(rows.defs.map((c) => c.id)).toEqual(['transit', 'data', 'list']);
        expect(rows.enabled('data')).toBe(true);
    });

    it('regression: worldViewItems is the ONE Views list both menus draw: Data present and marked disabled when off', () => {
        expect(worldViewItems(L, CAMERAS, byId(['transit', 'list']))).toEqual([
            { id: 'transit', label: L.viewTransit }, { id: 'data', label: L.viewData, disabled: true }, { id: 'list', label: L.viewList },
        ]);
        expect(worldViewItems(L, CAMERAS, byId(['transit', 'data'])).find((v) => v.id === 'data')?.disabled).toBeUndefined();
    });

    it('regression: without a source reader the Data camera is not available (its schema could never be read, so it waited forever)', () => {
        const graph = surfaceFixture();
        const withSchema = { ...graph, nodes: [...graph.nodes, { ...graph.nodes.find((n) => n.kind === 'file')!, ref: 'src:sys::db/schema.sql' as const, label: 'db/schema.sql' }] };
        const data = CAMERAS.find((c) => c.id === 'data')!;
        const env: SurfaceEnv = { webgl: true, reducedMotion: false, hasLines: true, compact: false };
        expect(data.available(withSchema, { ...env, canReadSource: true })).toBe(true);
        expect(data.available(withSchema, { ...env, canReadSource: false })).toBe(false);
    });

    it('keeps a host camera outside the registry, last', () => {
        const extra = { ...CAMERAS[0]!, id: 'host-only' } as unknown as CameraDef;
        expect(worldCameraRows(CAMERAS, [CAMERAS[0]!, extra]).defs.map((c) => c.id)).toEqual(['transit', 'data', 'host-only']);
    });
});

describe('regression: the world\'s Views rows (SceneOverlay portalled into the Views menu)', () => {
    it('Data sits in registry order, disabled with the no-schema reason', () => {
        const views = document.createElement('div');
        document.body.append(views);
        const world = { copy, views, hud: null } as unknown as WorldGraph;
        render(<WorldGraphContext.Provider value={world}>
            <SceneOverlay labels={L} cameras={byId(['transit', 'graph', 'flow', 'list'])} mode="transit" onMode={vi.fn()} stations={[]} question={'none' as never} onQuestion={vi.fn()} />
        </WorldGraphContext.Provider>);
        const rows = within(views).getAllByRole('menuitem');
        expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual(['kg-camera-transit', 'kg-camera-graph', 'kg-camera-flow', 'kg-camera-data', 'kg-camera-list']);
        const data = within(views).getByTestId('kg-camera-data') as HTMLButtonElement;
        expect(data.disabled).toBe(true);
        expect(data.title).toBe(copy.viewDataNone);
        expect(data.textContent).toContain(L.viewData);
        views.remove();
    });
});
