/** The code dossier's contract (docs/specs/code-dossier.md §1): six interrogatives, every answer with its evidence. Pure. */

import type { ViewSpec } from '../viewSpec.js';

export const DOSSIER_FACETS = ['who', 'what', 'where', 'when', 'why', 'how'] as const;
export type DossierFacet = (typeof DOSSIER_FACETS)[number];

export type EvidenceSource =
    | 'codeowners' | 'git' | 'commit' | 'ticket'                    // who / when / why
    | 'adr' | 'doc-comment' | 'readme' | 'doc-mention' | 'test-name' // why / what
    | 'entry-point' | 'route' | 'deploy' | 'schedule'                // when / where
    | 'layer' | 'community' | 'system' | 'path'                      // where
    | 'export' | 'schema' | 'glossary'                               // what
    | 'call-graph' | 'external' | 'pattern' | 'concurrency';         // how

export interface DossierEvidence {
    source: EvidenceSource;
    /** A NodeRef, root-relative path, commit sha, or URL. */
    ref: string;
    /** 1-based. */
    line?: number;
    /** ISO time, for git/commit evidence. */
    at?: string;
    /** Verbatim, at most 200 characters. */
    excerpt?: string;
}

export interface DossierAnswer {
    facet: DossierFacet;
    /** Answer kind, e.g. `who.owner`; also the label key under `dossier.answers.<id>`. */
    id: string;
    /** Values the label template interpolates (spec §11). */
    params: Record<string, string | number>;
    /** At least one. */
    evidence: DossierEvidence[];
    /** `declared` = a human wrote it; `derived` = computed. */
    basis: 'declared' | 'derived';
    /** 0..1, rank inside its facet. */
    weight: number;
    view?: ViewSpec;
}

export type DossierGapReason = 'no-history' | 'no-text' | 'not-found' | 'not-applicable';
export interface DossierGap { facet: DossierFacet; reason: DossierGapReason }

export interface CodeDossier {
    version: 1;
    rootId: string;
    /** The NodeRef the dossier is about. */
    scope: string;
    label: string;
    /** Sorted by facet order, then weight descending. */
    answers: DossierAnswer[];
    /** One per wanted facet that has no answer. */
    gaps: DossierGap[];
    basis: { graphVersion: string; headSha?: string; historyCommits: number; historySince?: string };
}
