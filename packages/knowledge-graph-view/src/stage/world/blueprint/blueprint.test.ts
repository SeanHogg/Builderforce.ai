// @vitest-environment jsdom
/** A diagram in the world is a flat blueprint on the ground (mockup DIAGRAM_FAMILIES / BLUEPRINTS / drawBlueprint, M:2315-2373). */
import { describe, expect, it, vi } from 'vitest';
import { diagramIdOf } from '../../../surface/diagrams/catalog';
import { DIAGRAM_FAMILIES, diagramFamilyOf, diagramRoute, type BlueprintKind } from '../../../surface/diagrams/families';
import type { Diagram } from '../../../surface/diagrams/model';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import { blueprintTitle, DIAGRAM_FAMILY_COPY } from '../../../viewSpec/diagramFamilyCopy';
import type { StageBus } from '../../anchor/stageBus';
import { fillTemplate } from '../../../labels';
import { BLUEPRINT_CAPS, BLUEPRINT_PAINTERS, blueprintHidden, drawBlueprint, gridCells, type Blueprint2D } from './blueprintPaint';
import { sheetFrame, sheetKey } from './BlueprintSheet';
import { getBlueprint, setBlueprint, type BlueprintState } from './blueprintStore';

/** A 2D context that records every call (and lets the painters set its fields). */
function recorder() {
    const calls: { name: string; args: unknown[] }[] = [];
    const fields: Record<string, unknown> = {};
    const ctx = new Proxy(fields, {
        get: (target, name: string) => name in target ? target[name] : name === 'measureText' ? (t: string) => ({ width: t.length * 10 }) : (...args: unknown[]) => { calls.push({ name, args }); },
        set: (target, name: string, value) => { target[name] = value; return true; },
    }) as unknown as Blueprint2D;
    return { ctx, calls, texts: () => calls.filter((c) => c.name === 'fillText').map((c) => c.args[0]) };
}

const diagram: Diagram = {
    nodes: [{ id: 'a', label: 'orders', kind: 'entity', members: [{ text: 'id' }, { text: 'total' }] }, { id: 'b', label: 'customers', kind: 'entity', members: [{ text: 'id' }] }],
    edges: [{ from: 'b', to: 'a', kind: 'oneToMany', label: 'places' }],
};

describe('DIAGRAM_FAMILIES', () => {
    it('names only catalog diagrams, each family with its copy', () => {
        for (const family of DIAGRAM_FAMILIES) {
            expect(copy[DIAGRAM_FAMILY_COPY[family.id]]).toBeTruthy();
            for (const [id] of family.items) expect(diagramIdOf(id)).toBe(id);
        }
    });

    it('routes Sequence and the code city to views of the same marks; the rest are sheets', () => {
        expect(diagramRoute(diagramFamilyOf('sequenceDiagram').kind)).toBe('sequence');
        expect(diagramRoute(diagramFamilyOf('codeCity').kind)).toBe('transit');
        expect(diagramFamilyOf('erd')).toEqual({ family: 'data', kind: 'table' });
        expect(diagramFamilyOf('profileDiagram')).toEqual({ family: null, kind: 'boxes' });
        expect(blueprintTitle(copy, 'data', 'ERD')).toBe(`${copy.diagramFamilyData} · ERD`);
        expect(blueprintTitle(copy, null, 'Profile')).toBe('Profile');
    });
});

describe('the blueprint painters', () => {
    it('has one painter per kind, and every painter draws the diagram\'s names', () => {
        const kinds: BlueprintKind[] = ['boxes', 'nest', 'flow', 'lanes', 'matrix', 'map', 'table'];
        expect(Object.keys(BLUEPRINT_PAINTERS).sort()).toEqual([...kinds].sort());
        for (const kind of kinds) {
            const r = recorder();
            drawBlueprint(r.ctx, 1024, 1024, kind, diagram, { title: 'Data · ERD', subtitle: 'shop' }, { paper: 'rgb(0,0,255)', ink: 'rgb(255,255,255)' });
            expect(r.texts(), kind).toContain('DATA · ERD');
            expect(r.texts(), kind).toContain('shop');
            expect(r.texts().some((t) => String(t).includes('orders')), kind).toBe(true);
        }
    });

    it('paints the paper in the given tone (theme tokens, never a literal)', () => {
        const r = recorder();
        drawBlueprint(r.ctx, 512, 512, 'boxes', diagram, { title: 't', subtitle: 's' }, { paper: 'rgb(1,2,3)', ink: 'rgb(4,5,6)' });
        expect(r.calls[0]).toEqual({ name: 'fillRect', args: [0, 0, 512, 512] });
    });

    it('regression: a capped painter counts what it left off in the title block, never silently', () => {
        const many: Diagram = { nodes: Array.from({ length: 20 }, (_, i) => ({ id: `n${i}`, label: `t${i}`, kind: 'entity' })), edges: [] };
        expect(blueprintHidden('table', many)).toBe(20 - BLUEPRINT_CAPS.table);
        expect(blueprintHidden('map', diagram)).toBe(0);
        for (const kind of Object.keys(BLUEPRINT_CAPS) as BlueprintKind[]) {
            const r = recorder();
            drawBlueprint(r.ctx, 1024, 1024, kind, many, { title: 't', subtitle: 's', more: '+9 more' }, { paper: 'p', ink: 'i' });
            expect(r.texts(), kind).toContain('+9 more');
            expect(r.texts().filter((t) => /^t\d+$/.test(String(t))).length, kind).toBeLessThanOrEqual(BLUEPRINT_CAPS[kind]);
        }
        const plain = recorder();
        drawBlueprint(plain.ctx, 1024, 1024, 'table', diagram, { title: 't', subtitle: 's' }, { paper: 'p', ink: 'i' });
        expect(plain.texts()).not.toContain('+9 more');
        expect(fillTemplate(copy.blueprintMore, { count: 14 })).toBe('+14 more');
    });

    it('lays out grid cells inside the area', () => {
        const cells = gridCells(3, { x: 0, y: 0, w: 200, h: 100 }, 2, 0);
        expect(cells).toHaveLength(3);
        expect(cells[1]).toEqual({ x: 100, y: 0, w: 100, h: 50 });
        expect(cells[2]).toEqual({ x: 0, y: 50, w: 100, h: 50 });
    });
});

describe('the blueprint sheet', () => {
    it('lies at the centre of what is placed, or beside the pick', () => {
        const placement = { bounds: { min: [-10, 0, -20], max: [30, 0, 20] }, position: new Float32Array([5, 0, 6]) } as never;
        expect(sheetFrame(placement, -1)).toEqual({ x: 10, z: 0, side: 18 });
        expect(sheetFrame(placement, 0)).toEqual({ x: 5 + 9, z: 6, side: 18 });
        expect(sheetFrame(null, -1)).toEqual({ x: 0, z: 0, side: 12 });
    });

    it('repaints when the diagram, its title or the tones change', () => {
        const sheet: BlueprintState = { id: 'erd', kind: 'table', title: 'Data · ERD', subtitle: 'shop', model: diagram, anchor: null };
        expect(sheetKey(sheet, 'a', 'b')).toBe(sheetKey({ ...sheet }, 'a', 'b'));
        expect(sheetKey(sheet, 'a', 'b')).not.toBe(sheetKey({ ...sheet, subtitle: 'api' }, 'a', 'b'));
        expect(sheetKey(sheet, 'a', 'b')).not.toBe(sheetKey(sheet, 'c', 'b'));
    });

    it('regression: repaints when a field is renamed or the "+N more" count changes', () => {
        const sheet: BlueprintState = { id: 'erd', kind: 'table', title: 't', subtitle: 's', model: diagram, anchor: null };
        const renamed: Diagram = { ...diagram, nodes: [{ ...diagram.nodes[0]!, members: [{ text: 'id' }, { text: 'grand_total' }] }, diagram.nodes[1]!] };
        expect(sheetKey(sheet, 'a', 'b')).not.toBe(sheetKey({ ...sheet, model: renamed }, 'a', 'b'));
        expect(sheetKey(sheet, 'a', 'b')).not.toBe(sheetKey({ ...sheet, more: '+3 more' }, 'a', 'b'));
    });

    it('the store hands the stage\'s blueprint to the sheet and asks for a frame', () => {
        const bus = { invalidate: vi.fn() } as unknown as StageBus;
        const sheet: BlueprintState = { id: 'erd', kind: 'table', title: 't', subtitle: 's', model: diagram, anchor: null };
        setBlueprint(bus, sheet);
        expect(getBlueprint(bus)).toBe(sheet);
        expect(bus.invalidate).toHaveBeenCalled();
        setBlueprint(bus, null);
        expect(getBlueprint(bus)).toBeNull();
    });
});
