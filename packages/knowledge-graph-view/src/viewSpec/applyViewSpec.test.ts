import { describe, expect, it } from 'vitest';
import { planViewSpec, type ViewSpecContext } from './applyViewSpec';
import type { ViewSpec } from '../types';

const REFS = new Set(['src:ws::a.ts', 'src:ws::b.ts', 'src:ws::pkg']);
const context = (over: Partial<ViewSpecContext> = {}): ViewSpecContext => ({
    cameras: ['transit', 'graph', 'map', 'list'],
    lenses: ['structure', 'unused'],
    hasRef: (ref) => REFS.has(ref),
    stationOf: (ref) => (REFS.has(ref) ? `station:${ref}` : undefined),
    pathOf: (ref) => (ref.startsWith('src:ws::') ? ref.slice('src:ws::'.length) : undefined),
    canOpenSource: true,
    ...over,
});
const spec = (over: Partial<ViewSpec> = {}): ViewSpec => ({ title: 'T', view: 'map', pieces: [], ...over });

describe('planViewSpec', () => {
    it('picks the camera the spec names', () => {
        const { plan, report } = planViewSpec(spec({ view: 'list' }), context());
        expect(plan.camera).toBe('list');
        expect(report.applied).toEqual(['view']);
    });

    it('reports a camera the graph does not offer as notFound and leaves the camera alone', () => {
        const { plan, report } = planViewSpec(spec({ view: '3d' }), context());
        expect(plan.camera).toBeUndefined();
        expect(report.notFound).toEqual(['view:3d']);
    });

    it('applies a lens on offer, and reports one that is not', () => {
        expect(planViewSpec(spec({ lens: 'unused' }), context()).plan.lens).toBe('unused');
        expect(planViewSpec(spec({ lens: 'security' }), context()).report.notFound).toEqual(['lens:security']);
    });

    it('applies a colour metric, and reports an unknown one', () => {
        expect(planViewSpec(spec({ colourBy: 'owner' }), context()).plan.colourBy).toBe('owner');
        expect(planViewSpec(spec({ colourBy: 'vibes' }), context()).report.notFound).toEqual(['colourBy:vibes']);
    });

    it('drills into the station of the scope ref; an unknown scope is notFound', () => {
        const ok = planViewSpec(spec({ scope: 'src:ws::pkg' }), context());
        expect(ok.plan.scope).toBe('station:src:ws::pkg');
        expect(ok.report.applied).toContain('scope');
        expect(planViewSpec(spec({ scope: 'src:ws::nope' }), context()).report.notFound).toEqual(['scope:src:ws::nope']);
    });

    it('a ref the graph has but no station holds is notFound for scope', () => {
        const { plan, report } = planViewSpec(spec({ scope: 'src:ws::a.ts' }), context({ stationOf: () => undefined }));
        expect(plan.scope).toBeUndefined();
        expect(report.notFound).toEqual(['scope:src:ws::a.ts']);
    });

    it('selects a ref and lights it (the path Show uses)', () => {
        const { plan, report } = planViewSpec(spec({ select: 'src:ws::a.ts' }), context());
        expect(plan.select).toBe('src:ws::a.ts');
        expect(plan.focus).toEqual(['src:ws::a.ts']);
        expect(report.applied).toContain('select');
        expect(report.drawn).toBe(1);
    });

    it('an unknown select is notFound and selects nothing', () => {
        const { plan, report } = planViewSpec(spec({ select: 'src:ws::gone.ts' }), context());
        expect(plan.select).toBeUndefined();
        expect(plan.focus).toEqual([]);
        expect(report.notFound).toEqual(['select:src:ws::gone.ts']);
    });

    it('opens the line of the selected file when the host can open source', () => {
        const { plan, report } = planViewSpec(spec({ select: 'src:ws::a.ts', line: 12 }), context());
        expect(plan.open).toEqual({ path: 'a.ts', startLine: 12, endLine: 12 });
        expect(report.applied).toContain('line');
    });

    it('reports line as unsupported with no selection, no path or no editor', () => {
        expect(planViewSpec(spec({ line: 3 }), context()).report.unsupported).toEqual(['line']);
        expect(planViewSpec(spec({ select: 'src:ws::a.ts', line: 3 }), context({ canOpenSource: false })).report.unsupported).toEqual(['line']);
    });

    it('highlights the refs it finds and names the ones it does not', () => {
        const { plan, report } = planViewSpec(spec({ highlight: ['src:ws::a.ts', 'src:ws::gone.ts', 'src:ws::b.ts'] }), context());
        expect(plan.focus).toEqual(['src:ws::a.ts', 'src:ws::b.ts']);
        expect(report.notFound).toEqual(['highlight:src:ws::gone.ts']);
        expect(report.applied).toContain('highlight');
    });

    it('the selection joins the highlight without repeating', () => {
        const { plan } = planViewSpec(spec({ highlight: ['src:ws::a.ts'], select: 'src:ws::a.ts' }), context());
        expect(plan.focus).toEqual(['src:ws::a.ts']);
    });

    it('dimOthers is satisfied by a focus, and unsupported without one', () => {
        expect(planViewSpec(spec({ highlight: ['src:ws::a.ts'], dimOthers: true }), context()).report.applied).toContain('dimOthers');
        expect(planViewSpec(spec({ dimOthers: true }), context()).report.unsupported).toEqual(['dimOthers']);
        expect(planViewSpec(spec({ highlight: ['src:ws::a.ts'], dimOthers: false }), context()).report.unsupported).toEqual(['dimOthers:false']);
    });

    it('reports the fields the view cannot show, never dropping them silently', () => {
        const { report } = planViewSpec(spec({ say: 'Look here', height: 'loc', pieces: ['a.md'] }), context());
        expect(report.unsupported).toEqual(['say', 'height', 'pieces']);
    });

    it('a spec of only a title and a view reports nothing missing', () => {
        const { report } = planViewSpec(spec(), context());
        expect(report).toEqual({ applied: ['view'], notFound: [], unsupported: [], drawn: 0 });
    });
});
