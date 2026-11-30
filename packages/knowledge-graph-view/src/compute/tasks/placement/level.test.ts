import { describe, expect, it } from 'vitest';
import type { KNode, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { MARK_TYPE_ORDER } from '../../../shapes';
import { withDocs } from '../../../surface/transit/testFixtures';
import { surfaceFixture } from '../../../testing';
import type { Placement } from '../../../stage/types';
import { buildStageModel, type StageModel } from '../stageModel';
import { PLACEMENTS, type PlacementReq } from './index';
import { levelChildren, levelOf } from './levelChildren';
import { FOOT, heightOf, MINIS_MAX } from './levelGeometry';
import { drillKeyOf } from './request';

const req = (m: StageModel, over: Partial<PlacementReq> = {}): PlacementReq =>
    ({ graph: 1, generation: m.marks.generation, camera: 'map', drill: null, unfolded: null, pins: [], pathId: null, viewportBand: 2, lod: 0, depth: 1, ...over });
const place = (g: KnowledgeGraph, m: StageModel, over: Partial<PlacementReq> = {}): Placement => {
    const r = req(m, over), t = PLACEMENTS[r.camera](g, m, r);
    while (!t.step());
    return t.result();
};

/** The surface fixture with every file tagged by `system` and `app`. */
const tagged = (system: (path: string) => string, app: (path: string) => string, base: KnowledgeGraph = surfaceFixture()): KnowledgeGraph => ({
    ...base,
    nodes: base.nodes.map((n) => (n.kind === 'file' && n.pack === 'code' ? { ...n, system: system(n.ref), app: app(n.ref) } : n)) as KnowledgeGraph['nodes'],
});
const twoSystems = tagged((r) => (r.includes('web/') ? 'web' : 'backend'), (r) => (r.includes('web/') ? 'web/site' : r.includes('db/') ? 'backend/db' : 'backend/api'));
const oneSystem = tagged(() => 'repo', (r) => (r.includes('web/') ? 'web' : r.includes('api/') ? 'api' : r.includes('db/') ? 'db' : ''));

describe('the level scene (Map and 3D draw ONE level at a time)', () => {
    it('the world of two systems is the two systems, on one floor', () => {
        const model = buildStageModel(twoSystems);
        const p = place(twoSystems, model);
        expect(p.level).toMatchObject({ level: 'world', ref: null, total: 2 });
        expect(p.level!.children.map((c) => c.name).sort()).toEqual(['backend', 'web']);
        expect(p.level!.children.every((c) => c.kind === 'system' && c.form === 'slab' && c.h === 0.45)).toBe(true);
        expect(p.a11y).toHaveLength(2);
        expect(p.planes.filter((pl) => pl.kind === 'room')).toHaveLength(1);
        expect(p.liftWithDepth).toBe(true);
        expect(p.rig.view?.radius).toBeGreaterThan(0);
        // a system folder that the MarkSet holds is a `system` mark
        const web = model.marks.keys.indexOf('dir:web');
        expect(MARK_TYPE_ORDER[model.marks.type[web]!]).toBe('system');
    });

    it('a single system opens onto its apps (and the code stations that have no app)', () => {
        const model = buildStageModel(oneSystem);
        const kids = levelChildren(oneSystem, model, null);
        expect(kids.filter((c) => c.role === 'app').map((c) => c.key).sort()).toEqual(['dir:api', 'dir:db', 'dir:web']);
        expect(kids.filter((c) => c.role === 'station').length).toBeGreaterThan(0);
        const p = place(oneSystem, model);
        // 3 apps + the loose station(s) (a station is also a 'component'; an app whose path is its system's folds into its stations): the scene draws exactly the level's children.
        expect(p.level!.children.length).toBe(kids.length);
        expect(p.level!.children.filter((c) => c.kind === 'component').length).toBe(3 + kids.filter((c) => c.role === 'station').length);
    });

    it('a system frame draws its apps; an app frame draws its stations', () => {
        const model = buildStageModel(twoSystems);
        const sys = place(twoSystems, model, { drill: drillKeyOf({ level: 'system', ref: 'backend' }) });
        expect(sys.level).toMatchObject({ level: 'system', ref: 'backend' });
        expect(sys.level!.children.length).toBeGreaterThan(0);
        const app = place(twoSystems, model, { drill: drillKeyOf({ level: 'app', ref: 'backend/api' }) });
        expect(app.level).toMatchObject({ level: 'app', ref: 'backend/api' });
        expect(app.level!.children.every((c) => c.kind === 'component' || c.kind === 'store')).toBe(true);
        expect(app.planes[0]!.tone).not.toBe(place(twoSystems, model).planes[0]!.tone);   // inside a level the floor is the room tone
    });

    it('non-code stations are not children of any level: they are counted as not on the map', () => {
        const graph = withDocs();
        const model = buildStageModel(graph);
        const lv = levelOf(graph, model, null);
        expect(lv.children.map((c) => c.name)).not.toContain('docs');
        expect(lv.notOnMap.stations).toBeGreaterThanOrEqual(1);
        expect(lv.notOnMap.examples).toContain('docs');
        const p = place(graph, model);
        expect(p.level!.notOnMap).toEqual(lv.notOnMap);
    });

    it('regression: a hidden tool folder (.github) is never a system, app or station of any level', () => {
        const ci = 'src:sys::.github/workflows/ci.yml';
        const workflow = { ref: ci, kind: 'file', label: 'ci.yml', pack: 'code', importance: 0.3, origin: 'extracted', partition: 'infrastructure', system: 'repo', app: '.github' } as KnowledgeGraph['nodes'][number];
        const graph: KnowledgeGraph = { ...oneSystem, nodes: [...oneSystem.nodes, workflow] };
        const model = buildStageModel(graph);
        const world = levelOf(graph, model, null);
        const sys = levelOf(graph, model, { level: 'system', ref: 'repo' });
        for (const lv of [world, sys]) {
            expect(lv.children.map((c) => c.name)).not.toContain('.github');
            expect(lv.children.flatMap((c) => c.refs)).not.toContain(ci);
        }
        expect(levelChildren(graph, model, null).map((c) => c.key)).not.toContain('dir:.github');
        // The same graph without the workflow draws the same children: the hidden folder changes nothing on the map.
        expect(world.children.map((c) => c.name)).toEqual(levelOf(oneSystem, buildStageModel(oneSystem), null).children.map((c) => c.name));
    });

    it('a footprint is rectangular: aspect = the kind\'s depth ÷ width; heights follow the kind', () => {
        const model = buildStageModel(twoSystems);
        const p = place(twoSystems, model);
        for (const c of p.level!.children) expect(p.aspect![c.slot]).toBeCloseTo(FOOT.system[1] / FOOT.system[0], 5);
        expect(p.aspect).toHaveLength(model.marks.keys.length);
        expect(heightOf('component', 3)).toBe(0.45);
        expect(heightOf('system', undefined)).toBe(0.45);
        expect(heightOf('store', 1)).toBe(1);
        expect(heightOf('table', 1)).toBe(0.7);
        expect(heightOf('file', 3)).toBeCloseTo(0.45 + 3 * 0.36, 8);
        expect(heightOf('class', 1)).toBeCloseTo(0.45 + 0.36, 8);
        expect(heightOf('method', 2)).toBeCloseTo(0.35 + 2 * 0.22, 8);
        expect(heightOf('file', 9)).toBe(heightOf('file', 3));
        // Flat collapses through depth: extrude is the height at depth 1, nothing at 0.
        const flat = place(twoSystems, model, { depth: 0 });
        for (const { slot } of flat.a11y) expect(flat.extrude[slot]).toBe(0);
    });

    it('at most 12 miniatures stand on a roof, and links never outnumber twice the children', () => {
        const files: KNode[] = Array.from({ length: 20 }, (_, i) => ({
            ref: `src:big::big/f${i}.ts`, kind: 'file', label: `f${i}.ts`, pack: 'code', importance: 0.5 - i / 100, origin: 'extracted', partition: 'application', area: 'src:big::area/Big',
        }) as KNode);
        const area = { ref: 'src:big::area/Big', kind: 'area', label: 'Big', pack: 'code', importance: 0.9, origin: 'extracted' } as KNode;
        const other = { ref: 'src:big::web/main.tsx', kind: 'file', label: 'main.tsx', pack: 'code', importance: 0.5, origin: 'extracted', partition: 'entry' } as KNode;
        const base = surfaceFixture('big');
        const graph: KnowledgeGraph = { ...base, nodes: [area, ...files, other], edges: [{ from: other.ref, to: files[0]!.ref, kind: 'references', weight: 1, origin: 'extracted' }], findings: [] };
        const model = buildStageModel(graph);
        const p = place(graph, model);
        const big = model.stations.stations.find((s) => s.name === 'Big')!;
        const bigSlot = model.stationSlot.get(big.id)!;
        const minis = files.filter((f) => p.scale[model.nodeSlot.get(f.ref)!]! > 0);
        expect(minis).toHaveLength(MINIS_MAX);
        for (const f of minis) expect(model.marks.parentStation[model.nodeSlot.get(f.ref)!]).toBe(bigSlot);
        const hall = p.links.find((b) => b.family === 'hall')!;
        expect(hall.lineIds!.length).toBe(hall.group.length === 0 ? 0 : hall.lineIds!.length);
        expect(hall.lineIds!.length).toBeLessThanOrEqual(2 * p.level!.children.length);
        expect(p.level!.children.find((c) => c.slot === bigSlot)!.minis).toBe(20);
    });

    it('a package frame draws the files of the station, with ghosts for what it reaches', () => {
        const graph = surfaceFixture();
        const model = buildStageModel(graph);
        const api = model.stations.stations.find((s) => s.name === 'API')!;
        const p = place(graph, model, { drill: drillKeyOf({ level: 'package', ref: api.id }) });
        expect(p.level).toMatchObject({ level: 'package', ref: api.id });
        expect(p.level!.children.length).toBeGreaterThan(0);
        expect(p.scale[model.stationSlot.get(api.id)!]).toBe(0);
    });
});

describe('the building-height picker (the request\'s `height`: loc | parts | changes)', () => {
    /** The two-system world with lines on the web files only; the backend carries the churn (surfaceFixture) and more files. */
    const sized: KnowledgeGraph = {
        ...twoSystems,
        nodes: twoSystems.nodes.map((n) => (n.ref.includes('web/') && n.kind === 'file' ? { ...n, badges: { ...n.badges, lines: 4000 } } : n)) as KnowledgeGraph['nodes'],
    };
    const heights = (g: KnowledgeGraph, height?: PlacementReq['height']): Record<string, number> => {
        const p = place(g, buildStageModel(g), height ? { height } : {});
        return Object.fromEntries(p.level!.children.map((c) => [c.name, c.h]));
    };
    const taller = (h: Record<string, number>): string => (h.web! > h.backend! ? 'web' : 'backend');

    it('Parts and Changes order the children differently from Lines', () => {
        expect(taller(heights(sized, 'loc'))).toBe('web');
        expect(taller(heights(sized, 'changes'))).toBe('backend');
        expect(taller(heights(sized, 'parts'))).toBe('backend');
    });

    it('the biggest sibling is 3.5 units and a child with no reading stands at the scale floor (0.4), not the complexity height', () => {
        const loc = heights(sized, 'loc');
        expect(loc.web).toBeCloseTo(0.4 + 3.1, 6);
        expect(loc.backend).toBe(0.4);   // no `lines` badge on the backend
        const changes = heights(sized, 'changes');
        expect(changes.backend).toBeCloseTo(0.4 + 3.1, 6);
        expect(changes.web).toBe(0.4);   // no churn on the web files
    });

    it('no height in the request leaves the complexity heights, and the choice is part of the key', () => {
        expect(Object.values(heights(sized)).every((h) => h === 0.45)).toBe(true);
        const m = buildStageModel(sized);
        const keys = [undefined, 'loc', 'parts', 'changes'].map((height) => place(sized, m, height ? { height: height as PlacementReq['height'] } : {}).cacheKey);
        expect(new Set(keys).size).toBe(4);
    });

    it('Parts counts the symbols under a child', () => {
        const symbols = Array.from({ length: 30 }, (_, i) => ({ ref: `src:sys::web/main.tsx#s${i}`, kind: 'symbol', label: `s${i}`, pack: 'code', importance: 0.1, origin: 'extracted' }) as KNode);
        const withMany: KnowledgeGraph = { ...sized, nodes: [...sized.nodes, ...symbols] };
        expect(taller(heights(withMany, 'parts'))).toBe('web');
    });
});
