/**
 * What the Act tab reads off the graph and the surface: the findings (scoped by the stations, then, only when a question is asked, by what it lit), the Details list
 * (scoped by the lens, never by what a question lit: the lens pick lights stations, and that must not empty its own list), the fixes already resolved, whether the
 * source can apply a fix for a kind, and the files that usually change with the ones "What changed?" shows. One hook, so the Act tab and the diagnostics read the same.
 */

import { useMemo } from 'react';
import type { Finding, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { KnowledgeGraphSource } from '../types';
import { lensFindings, type LensDef } from '../lenses';
import { partnersOf } from './coChange';
import { canApplyKind } from './codemods';
import { isResolved } from './fix/fixFlow';
import { questionDef } from './questions';
import { scopeFindings } from './scope';
import type { SurfaceModel } from './useSurface';

export interface ActFindings {
    findings: Finding[];
    listedFindings: Finding[];
    resolvedFixes: Set<string>;
    /** `false` when the source applies no fix at all; else whether it can for a finding kind. */
    canApplyFor: false | ((kind: string) => boolean);
    changedPartners: ReturnType<typeof partnersOf> | undefined;
}

export function useActFindings(graph: KnowledgeGraph, surface: SurfaceModel, lens: LensDef, source: KnowledgeGraphSource): ActFindings {
    // A line-scoped question (the picture, its path) lights the path, not an answer: the findings stay scoped by the stations only.
    const asking = !questionDef(surface.question).lineScoped;
    const findings = useMemo(() => {
        const scoped = scopeFindings(graph.findings, surface.stations, surface.scope);
        return asking && surface.lit ? scopeFindings(scoped, surface.stations, surface.lit) : scoped;
    }, [graph.findings, surface.stations, surface.scope, surface.lit, asking]);
    const listedFindings = useMemo(
        () => scopeFindings(lensFindings(lens, graph), surface.stations, surface.scope),
        [lens, graph, surface.stations, surface.scope],
    );
    const resolvedFixes = useMemo(() => new Set(Object.values(surface.fixFlows).filter(isResolved).map((f) => f.findingId)), [surface.fixFlows]);
    const canApplyFor = useMemo(() => (source.applyFix ? (kind: string) => canApplyKind(source, kind) : false), [source]);
    // "What changed?" (PRD 38 P4): the files that usually change with the changed ones and are not touched yet.
    const changedPartners = useMemo(() => (surface.question === 'changed' ? partnersOf(graph, surface.changedFiles ?? []) : undefined), [surface.question, graph, surface.changedFiles]);
    return { findings, listedFindings, resolvedFixes, canApplyFor, changedPartners };
}
