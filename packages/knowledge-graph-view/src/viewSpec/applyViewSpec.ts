/**
 * `planViewSpec` — the ONE pure reducer from a {@link ViewSpec} (what an agent or a dossier link asks the visualizer to show) to the
 * view's EXISTING state changes. It owns no state: the root hands it what the view can show (`ViewSpecContext`) and applies the
 * returned plan through the setters the surface already has (`useViewSpec.ts`), so the camera, lens, drill, focus and selection
 * move exactly as they do when the person picks them.
 *
 * Field map: `view` → camera; `lens` → lens; `scope` → drill into that ref's station; `select` → focus + select (the path Show uses);
 * `line` → open that line of the selected file in the host's editor; `highlight[]` → focus those refs (lit, the rest dimmed);
 * `dimOthers: true` → satisfied by that focus; `colourBy` → the overlay's colour metric. `pieces`, `height`, `say` and the
 * `dimOthers: false` of a focus are reported `unsupported`, never dropped silently; a named ref, view, lens or metric the graph does
 * not have is reported `notFound`. `title` is the spec's caption identity, not a view state, so it is not reported.
 */

import { METRICS, type MetricId } from '../surface/overlays';
import type { LensId, SourceLocation, ViewMode, ViewSpec } from '../types';

/** What the view can show right now. */
export interface ViewSpecContext {
    /** The camera ids on offer for this graph and environment. */
    cameras: readonly string[];
    /** The lens ids on offer for this graph. */
    lenses: readonly string[];
    /** Whether the ref can be shown: in the loaded graph, or the loaded graph is a top the focus load reaches around. */
    hasRef(ref: string): boolean;
    /** Whether the ref is really in the loaded graph (a truncated graph accepts every ref in `hasRef`). Absent = `hasRef` is exact. */
    isLoaded?(ref: string): boolean;
    /** The station that holds the ref; undefined when none does. */
    stationOf(ref: string): string | undefined;
    /** The file path of a file ref; undefined for any other ref. */
    pathOf(ref: string): string | undefined;
    /** The host can open a line of a file in its editor (`onOpenSource`). */
    canOpenSource: boolean;
}

/** What to do to the view, in the order the hook applies it. Every field is optional: absent = leave as it is. */
export interface ViewSpecPlan {
    camera?: ViewMode;
    lens?: LensId;
    /** A station id to drill into. */
    scope?: string;
    /** The refs to light (the highlight, plus the selection). */
    focus: string[];
    select?: string;
    colourBy?: MetricId;
    open?: SourceLocation;
}

/** What came of the spec: the fields applied, the things it named that the graph has not, the fields the view cannot show. */
export interface ViewSpecReport {
    applied: string[];
    notFound: string[];
    unsupported: string[];
    /** How many refs the spec resolved and the view lit (highlight, selection, scope). */
    drawn: number;
    /** Refs accepted on a truncated graph but not present in what is loaded: the view cannot say they are lit. Absent when none. */
    pending?: string[];
    /** Set when applying threw: the message, so the host's ask is answered instead of timing out. */
    error?: string;
}

const isMetric = (id: string): id is MetricId => (METRICS as readonly string[]).includes(id);

export function planViewSpec(spec: ViewSpec, ctx: ViewSpecContext): { plan: ViewSpecPlan; report: ViewSpecReport } {
    const plan: ViewSpecPlan = { focus: [] };
    const applied: string[] = [], notFound: string[] = [], unsupported: string[] = [];
    let drawn = 0;

    if (ctx.cameras.includes(spec.view)) { plan.camera = spec.view; applied.push('view'); } else notFound.push(`view:${spec.view}`);

    if (spec.lens !== undefined) {
        if (ctx.lenses.includes(spec.lens)) { plan.lens = spec.lens as LensId; applied.push('lens'); } else notFound.push(`lens:${spec.lens}`);
    }

    if (spec.colourBy !== undefined) {
        if (isMetric(spec.colourBy)) { plan.colourBy = spec.colourBy; applied.push('colourBy'); } else notFound.push(`colourBy:${spec.colourBy}`);
    }

    if (spec.scope !== undefined) {
        const station = ctx.hasRef(spec.scope) ? ctx.stationOf(spec.scope) : undefined;
        if (station) { plan.scope = station; applied.push('scope'); drawn += 1; } else notFound.push(`scope:${spec.scope}`);
    }

    const lit = new Set<string>();
    if (spec.highlight && spec.highlight.length > 0) {
        for (const ref of spec.highlight) {
            if (ctx.hasRef(ref)) lit.add(ref); else notFound.push(`highlight:${ref}`);
        }
        if (lit.size > 0) applied.push('highlight');
    }

    if (spec.select !== undefined) {
        if (ctx.hasRef(spec.select)) { plan.select = spec.select; lit.add(spec.select); applied.push('select'); } else notFound.push(`select:${spec.select}`);
    }
    plan.focus = [...lit];
    // A ref a truncated graph merely accepts is pending, not drawn: it is lit only if the focus load reaches it.
    const pending = plan.focus.filter((ref) => ctx.isLoaded?.(ref) === false);
    drawn += lit.size - pending.length;

    if (spec.dimOthers === true) {
        if (lit.size > 0) applied.push('dimOthers'); else unsupported.push('dimOthers');
    } else if (spec.dimOthers === false && lit.size > 0) {
        // A focus always dims what it does not light: "highlight without dimming" has no look to show.
        unsupported.push('dimOthers:false');
    }

    if (spec.line !== undefined) {
        const path = plan.select ? ctx.pathOf(plan.select) : undefined;
        if (path && ctx.canOpenSource) { plan.open = { path, startLine: spec.line, endLine: spec.line }; applied.push('line'); } else unsupported.push('line');
    }

    if (spec.say) unsupported.push('say');
    if (spec.height !== undefined) unsupported.push('height');
    if (spec.pieces.length > 0) unsupported.push('pieces');

    return { plan, report: { applied, notFound, unsupported, drawn, ...(pending.length > 0 ? { pending } : {}) } };
}
