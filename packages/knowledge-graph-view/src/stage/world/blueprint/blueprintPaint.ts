/**
 * The blueprint sheet's drawing (mockup bpPen / BLUEPRINTS / drawBlueprint, M:2330-2373): ink on blueprint paper, one small
 * painter per kind in a registry (never one switch), each drawing the diagram the picker built (`Diagram`: nodes, members,
 * edges). Pure functions of a 2D context, so they are tested with a recording context.
 */
import type { Diagram, DiagramNode } from '../../../surface/diagrams/model';
import type { BlueprintKind } from '../../../surface/diagrams/families';
import type { Paint2D } from '../board/canvasTexture';

/** The context a blueprint paints through: the board's subset plus paths. */
export type Blueprint2D = Paint2D & Pick<CanvasRenderingContext2D, 'moveTo' | 'lineTo' | 'stroke' | 'fill' | 'arc' | 'closePath'>;

export interface BlueprintTones { paper: string; ink: string }
export interface BlueprintArea { x: number; y: number; w: number; h: number }
/** The title block: the title, the district, and the localized "+N more" when the painter capped the nodes. */
export interface BlueprintSheetText { title: string; subtitle: string; more?: string | undefined }

export interface Pen {
    text(t: string, x: number, y: number, size?: number, align?: CanvasTextAlign): void;
    line(x1: number, y1: number, x2: number, y2: number): void;
    arrow(x1: number, y1: number, x2: number, y2: number): void;
    boxed(x: number, y: number, w: number, h: number, title: string, rows?: readonly string[]): void;
    dot(x: number, y: number, r?: number): void;
}

export function blueprintPen(ctx: Blueprint2D): Pen {
    const text: Pen['text'] = (t, x, y, size = 22, align = 'left') => { ctx.font = `${size}px ui-monospace, Consolas, monospace`; ctx.textAlign = align; ctx.fillText(t, x, y); ctx.textAlign = 'left'; };
    const line: Pen['line'] = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
    const arrow: Pen['arrow'] = (x1, y1, x2, y2) => {
        line(x1, y1, x2, y2);
        const a = Math.atan2(y2 - y1, x2 - x1);
        ctx.beginPath(); ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - 16 * Math.cos(a - 0.4), y2 - 16 * Math.sin(a - 0.4)); ctx.lineTo(x2 - 16 * Math.cos(a + 0.4), y2 - 16 * Math.sin(a + 0.4));
        ctx.closePath(); ctx.fill();
    };
    const boxed: Pen['boxed'] = (x, y, w, h, title, rows = []) => {
        ctx.strokeRect(x, y, w, h); text(title, x + 12, y + 30, 24);
        if (!rows.length) return;
        line(x, y + 44, x + w, y + 44);
        rows.forEach((r, i) => { if (74 + i * 26 < h) text(r, x + 12, y + 74 + i * 26, 19); });
    };
    const dot: Pen['dot'] = (x, y, r = 9) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
    return { text, line, arrow, boxed, dot };
}

/** A painter: the pen, the diagram (capped by the painter) and the drawing area. */
export type BlueprintPainter = (pen: Pen, diagram: Diagram, area: BlueprintArea) => void;

/** How many nodes each kind's painter draws: the rest are counted in the title block ("+N more"), never dropped silently. */
export const BLUEPRINT_CAPS: Readonly<Record<BlueprintKind, number>> = { boxes: 8, nest: 6, flow: 9, lanes: 7, matrix: 12, map: 14, table: 6 };

/** The nodes the kind's painter leaves off the sheet. */
export const blueprintHidden = (kind: BlueprintKind, diagram: Diagram): number => Math.max(0, diagram.nodes.length - BLUEPRINT_CAPS[kind]);

const rowsOf = (node: DiagramNode, n: number) => (node.members ?? []).slice(0, n).map((m) => m.text);

/** Cells of a `cols`-wide grid over the area, row by row. */
export function gridCells(count: number, area: BlueprintArea, cols: number, gap = 40): BlueprintArea[] {
    const rows = Math.max(1, Math.ceil(count / cols));
    const w = (area.w - gap * (cols - 1)) / cols, h = (area.h - gap * (rows - 1)) / rows;
    return Array.from({ length: count }, (_, i) => ({ x: area.x + (i % cols) * (w + gap), y: area.y + Math.floor(i / cols) * (h + gap), w, h }));
}

const centre = (c: BlueprintArea) => [c.x + c.w / 2, c.y + c.h / 2] as const;

/** Arrows for the edges between drawn nodes, centre to centre. */
function edgeArrows(pen: Pen, diagram: Diagram, cells: ReadonlyMap<string, BlueprintArea>, cap = 40): void {
    for (const edge of diagram.edges.slice(0, cap)) {
        const a = cells.get(edge.from), b = cells.get(edge.to);
        if (!a || !b || a === b) continue;
        const [ax, ay] = centre(a), [bx, by] = centre(b);
        pen.arrow(ax, ay, bx, by);
    }
}

const boxes: BlueprintPainter = (pen, diagram, area) => {
    const nodes = diagram.nodes.slice(0, BLUEPRINT_CAPS.boxes), cells = gridCells(nodes.length, area, 2, 60);
    nodes.forEach((node, i) => pen.boxed(cells[i]!.x, cells[i]!.y, cells[i]!.w, cells[i]!.h, node.label, rowsOf(node, 7).map((r) => '+ ' + r)));
};

const nest: BlueprintPainter = (pen, diagram, area) => {
    const groups = [...new Set(diagram.nodes.map((n) => n.group).filter((g): g is string => !!g))];
    pen.boxed(area.x, area.y, area.w, area.h, groups[0] ? `«${groups[0]}»` : '');
    const inner = { x: area.x + 40, y: area.y + 70, w: area.w - 80, h: area.h - 110 };
    const nodes = diagram.nodes.slice(0, BLUEPRINT_CAPS.nest), cells = gridCells(nodes.length, inner, 2);
    nodes.forEach((node, i) => pen.boxed(cells[i]!.x, cells[i]!.y, cells[i]!.w, cells[i]!.h, node.label, rowsOf(node, 4)));
    edgeArrows(pen, diagram, new Map(nodes.map((n, i) => [n.id, cells[i]!])), 12);
};

const flow: BlueprintPainter = (pen, diagram, area) => {
    const nodes = diagram.nodes.slice(0, BLUEPRINT_CAPS.flow), cells = gridCells(nodes.length, area, 3, 90);
    nodes.forEach((node, i) => { const c = cells[i]!; pen.boxed(c.x, c.y + c.h / 2 - 40, c.w, 80, node.label); });
    const at = new Map(nodes.map((n, i) => [n.id, { ...cells[i]!, y: cells[i]!.y + cells[i]!.h / 2 - 40, h: 80 }]));
    edgeArrows(pen, diagram, at, 20);
};

const lanes: BlueprintPainter = (pen, diagram, area) => {
    const nodes = diagram.nodes.slice(0, BLUEPRINT_CAPS.lanes), n = Math.max(1, nodes.length);
    const xOf = new Map(nodes.map((node, i) => [node.id, area.x + 70 + (n === 1 ? 0 : i * ((area.w - 140) / (n - 1)))]));
    nodes.forEach((node) => { const x = xOf.get(node.id)!; pen.text(node.label, x, area.y + 26, 18, 'center'); pen.line(x, area.y + 44, x, area.y + area.h); });
    diagram.edges.filter((e) => xOf.has(e.from) && xOf.has(e.to)).slice(0, 10).forEach((edge, k) => {
        const y = area.y + 110 + k * 70, a = xOf.get(edge.from)!, b = xOf.get(edge.to)!;
        pen.arrow(a, y, b, y);
        pen.text(`${k + 1}. ${edge.label ?? edge.kind}`, (a + b) / 2, y - 12, 18, 'center');
    });
};

const matrix: BlueprintPainter = (pen, diagram, area) => {
    const nodes = diagram.nodes.slice(0, BLUEPRINT_CAPS.matrix), n = Math.max(1, nodes.length), c = Math.min(area.w - 180, area.h - 60) / n;
    const linked = new Set(diagram.edges.map((e) => `${e.from}|${e.to}`));
    nodes.forEach((row, i) => {
        pen.text(row.label, area.x, area.y + 70 + i * c + c / 2, 18);
        pen.text(String(i + 1), area.x + 180 + i * c + c / 2, area.y + 40, 18, 'center');
        nodes.forEach((col, j) => {
            const x = area.x + 180 + j * c, y = area.y + 56 + i * c;
            pen.line(x, y, x + c, y); pen.line(x, y, x, y + c);
            if (i === j || linked.has(`${row.id}|${col.id}`) || linked.has(`${col.id}|${row.id}`)) pen.dot(x + c / 2, y + c / 2, i === j ? 5 : 12);
        });
    });
};

const map: BlueprintPainter = (pen, diagram, area) => {
    pen.arrow(area.x + 40, area.y + area.h, area.x + 40, area.y);
    pen.arrow(area.x + 40, area.y + area.h, area.x + area.w, area.y + area.h);
    diagram.nodes.slice(0, BLUEPRINT_CAPS.map).forEach((node, i) => {
        const x = area.x + 120 + ((node.x ?? i * 263) % (area.w - 220)), y = area.y + 80 + ((node.y ?? i * 197) % (area.h - 160));
        pen.dot(x, y); pen.text(node.label, x + 16, y + 6, 20);
    });
};

const table: BlueprintPainter = (pen, diagram, area) => {
    const nodes = diagram.nodes.slice(0, BLUEPRINT_CAPS.table), cells = gridCells(nodes.length, area, 2, 60);
    nodes.forEach((node, i) => pen.boxed(cells[i]!.x, cells[i]!.y, cells[i]!.w, cells[i]!.h, node.label, rowsOf(node, 6)));
    edgeArrows(pen, diagram, new Map(nodes.map((n, i) => [n.id, cells[i]!])), 12);
};

/** The painters, by kind: a new kind is one entry here and its id in `BlueprintKind`. */
export const BLUEPRINT_PAINTERS: Readonly<Record<BlueprintKind, BlueprintPainter>> = { boxes, nest, flow, lanes, matrix, map, table };

/** The whole sheet: paper, grid, border, the title block, then the kind's painter (the mockup's `drawBlueprint`). */
export function drawBlueprint(ctx: Blueprint2D, width: number, height: number, kind: BlueprintKind, diagram: Diagram, text: BlueprintSheetText, tones: BlueprintTones): void {
    ctx.fillStyle = tones.paper; ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = tones.ink; ctx.lineWidth = 1; ctx.globalAlpha = 0.1;
    ctx.beginPath();
    for (let i = 0; i <= width; i += 32) { ctx.moveTo(i, 0); ctx.lineTo(i, height); ctx.moveTo(0, i); ctx.lineTo(width, i); }
    ctx.stroke();
    ctx.globalAlpha = 1; ctx.fillStyle = tones.ink; ctx.lineWidth = 3; ctx.strokeRect(14, 14, width - 28, height - 28);
    const pen = blueprintPen(ctx);
    pen.text(text.title.toUpperCase(), 40, 64, 30);
    pen.text(text.subtitle, 40, 98, 20);
    if (text.more) pen.text(text.more, width - 40, 98, 20, 'right');
    BLUEPRINT_PAINTERS[kind](pen, diagram, { x: 50, y: 140, w: width - 100, h: height - 190 });
}
