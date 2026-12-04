/** What a dossier is computed from (docs/specs/code-dossier.md §1): hosts supply these ports, no algorithm lives in a host. */

import type { KNode, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { HistoryCommit } from '../historyPort.js';
import type { DossierAnswer, DossierFacet } from './model.js';

/** `paths` are the files covered: the file; every file under an area or the root; a symbol's file. */
export interface DossierScope { ref: string; node: KNode; paths: string[] }

export interface DossierInputs {
    graph: KnowledgeGraph;
    /** Absent on hosts with no history (browser upload, VFS). */
    history?: readonly HistoryCommit[];
    /** Absent when the host has no file text. */
    readText?: (path: string) => Promise<string | undefined>;
    now?: number;
}

export interface DossierExtractor {
    id: string;
    facet: DossierFacet;
    needs: readonly ('history' | 'text')[];
    extract(scope: DossierScope, inputs: DossierInputs): DossierAnswer[] | Promise<DossierAnswer[]>;
}
