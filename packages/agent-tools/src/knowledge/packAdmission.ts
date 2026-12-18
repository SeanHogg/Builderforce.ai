/**
 * knowledge/packAdmission.ts — what a portable pack must satisfy BEFORE it is installed anywhere (MEM-04 / MEM-13): the
 * IDE checks it before it replaces an uploaded pack (so a refused pack never removes the active one), and the server's
 * `packValidation` holds the BFKP rows of the same pack to the same rules before it writes a byte.
 *
 *   - compatibility: the pack's manifest version is the one this reader understands (`version: 1`);
 *   - destination scope: every scope, fact list, relation list and extracted record belongs to the pack's DECLARED root
 *     (`pack.rootId`) — a pack may not carry rows that would land in another root of the project;
 *   - paths: every source path and fact anchor is root-relative with no way out (`isPackPath`), so no host filesystem
 *     path (absolute, drive, UNC) or `..` traversal travels inside the archive.
 *
 * Pure: data in, problems out. Every problem is reported (not just the first), so a refusal names all of them.
 */

import { isPackPath } from './packKeyGuard.js';
import type { PortableKnowledgePack } from './portablePack.js';
import { sourcePathOf } from './rootId.js';

/** The manifest version this reader installs. */
export const PACK_MANIFEST_VERSION = 1;

export interface PackAdmissionProblem {
    code: 'incompatible_version' | 'undeclared_scope' | 'unsafe_path';
    detail: string;
}

/** A pack that may not be installed: every problem found. */
export class PackAdmissionError extends Error {
    constructor(readonly problems: readonly PackAdmissionProblem[]) {
        super(`knowledge pack refused: ${problems.slice(0, 5).map((p) => `${p.code} (${p.detail})`).join('; ')}${problems.length > 5 ? ` and ${problems.length - 5} more` : ''}`);
        this.name = 'PackAdmissionError';
    }
}

const shown = (s: string): string => JSON.stringify(s.length > 80 ? `${s.slice(0, 80)}…` : s);

/** The file part of a source ref's path (a section ref `a.md#x` names the file `a.md`); '' for a root-level output. */
const fileOf = (path: string): string => {
    const hash = path.indexOf('#');
    return hash < 0 ? path : path.slice(0, hash);
};

/** Every reason `pack` may not be installed; empty when it may. */
export function packAdmissionProblems(pack: PortableKnowledgePack): PackAdmissionProblem[] {
    const out: PackAdmissionProblem[] = [];
    if ((pack as { version?: unknown }).version !== PACK_MANIFEST_VERSION) {
        out.push({ code: 'incompatible_version', detail: `version ${JSON.stringify((pack as { version?: unknown }).version)}, expected ${PACK_MANIFEST_VERSION}` });
        return out; // the rest of an unknown version's shape is not this reader's to judge
    }
    const root = pack.rootId;
    const s = pack.snapshot;
    for (const scope of s.scopes) if (scope.rootId !== root) out.push({ code: 'undeclared_scope', detail: `scope ${shown(scope.rootId)}` });
    for (const key of Object.keys(s.facts)) if (key !== root) out.push({ code: 'undeclared_scope', detail: `facts of ${shown(key)}` });
    for (const key of Object.keys(s.relations)) if (key !== root) out.push({ code: 'undeclared_scope', detail: `relations of ${shown(key)}` });
    for (const list of Object.values(s.extracted)) {
        for (const e of list) {
            if (!e.sourceRef.startsWith('src:')) continue;
            const path = sourcePathOf(e.sourceRef, root);
            if (path === undefined) out.push({ code: 'undeclared_scope', detail: `extracted ${shown(e.sourceRef)}` });
            else if (fileOf(path) !== '' && !isPackPath(fileOf(path))) out.push({ code: 'unsafe_path', detail: `source ${shown(path)}` });
        }
    }
    for (const list of Object.values(s.facts)) {
        for (const f of list) {
            for (const a of f.fileAnchors ?? []) if (!isPackPath(a.path ?? '')) out.push({ code: 'unsafe_path', detail: `fact ${shown(f.key)} anchor ${shown(a.path ?? '')}` });
        }
    }
    return out;
}

/** Throws {@link PackAdmissionError} unless `pack` may be installed. */
export function assertPackAdmissible(pack: PortableKnowledgePack): void {
    const problems = packAdmissionProblems(pack);
    if (problems.length > 0) throw new PackAdmissionError(problems);
}
