/**
 * `useViewSpec` — applies a {@link ViewSpec} to the view, once per spec. The spec arrives as a prop (the web's `?view=` link, the
 * editor's `knowledge.view` frame); it is applied when its identity changes AND the graph is ready to be addressed, because a ref
 * or a station only exists once the graph and its stations have landed. What was applied is reported through `onViewApplied`.
 *
 * The decisions are `planViewSpec`'s (pure, tested alone); this hook only reads the latest context and setters at the moment of
 * applying and runs the plan through them, so the view's own state moves the way a person's pick moves it.
 */

import { useEffect, useRef } from 'react';
import type { LensId, SourceLocation, ViewMode, ViewSpec } from '../types';
import type { MetricId } from '../surface/overlays';
import { planViewSpec, type ViewSpecContext, type ViewSpecPlan, type ViewSpecReport } from './applyViewSpec';

/** The view's existing setters the plan runs through (the root passes the same functions its own pickers use). */
export interface ViewSpecActions {
    setCamera(mode: ViewMode): void;
    pickLens(id: LensId): void;
    /** Drills the map into a station. */
    enterScope(stationId: string): void;
    focusRefs(refs: string[]): void;
    select(ref: string): void;
    colourBy(metric: MetricId): void;
    openSource(location: SourceLocation): void;
}

export interface ViewSpecInput {
    spec: ViewSpec | undefined;
    /** The graph is loaded and its stations are built: refs can be addressed. */
    ready: boolean;
    context: ViewSpecContext;
    actions: ViewSpecActions;
    /** Answered with the report AND the spec it is about, so a host with several asks pending answers the right one. */
    onViewApplied?: ((report: ViewSpecReport, spec: ViewSpec) => void) | undefined;
    /** Set when the graph is in a terminal state that will never become ready (empty, failed, not reviewed here): the message the ask is answered with. */
    blocked?: string | undefined;
}

/** Runs the plan through the actions, in the order that lets each step see the one before it. */
export function runViewSpecPlan(plan: ViewSpecPlan, actions: ViewSpecActions): void {
    if (plan.camera) actions.setCamera(plan.camera);
    if (plan.lens) actions.pickLens(plan.lens);
    if (plan.colourBy) actions.colourBy(plan.colourBy);
    if (plan.scope) actions.enterScope(plan.scope);
    if (plan.focus.length > 0) actions.focusRefs(plan.focus);
    if (plan.select) actions.select(plan.select);
    if (plan.open) actions.openSource(plan.open);
}

export function useViewSpec(input: ViewSpecInput): void {
    const latest = useRef(input);
    latest.current = input;
    const done = useRef<ViewSpec | undefined>(undefined);
    const { spec, ready, blocked } = input;
    useEffect(() => {
        if (!spec || done.current === spec) return;
        const { context, actions, onViewApplied } = latest.current;
        if (!ready) {
            // A graph that will never be ready (empty, failed, not reviewed here) answers the ask now, with its own words, instead of letting the host time out.
            if (blocked && onViewApplied) {
                done.current = spec;
                onViewApplied({ applied: [], notFound: [], unsupported: [], drawn: 0, error: blocked }, spec);
            }
            return;
        }
        done.current = spec;
        const { plan, report } = planViewSpec(spec, context);
        try {
            runViewSpecPlan(plan, actions);
            onViewApplied?.(report, spec);
        } catch (error) {
            // Reported to the asker (the host's ask would otherwise time out), never swallowed.
            const message = error instanceof Error ? error.message : String(error);
            if (onViewApplied) onViewApplied({ applied: [], notFound: report.notFound, unsupported: report.unsupported, drawn: 0, error: message }, spec);
            else console.error('[knowledge-graph-view] applying the view spec failed', error);
        }
    }, [spec, ready, blocked]);
}
