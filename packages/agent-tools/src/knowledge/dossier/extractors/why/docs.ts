import { dirOf } from '../../../systemPaths.js';
import { isAdrCandidate } from '../../algorithms/adr.js';
import type { DossierExtractor } from '../../inputs.js';
import type { DossierEvidence } from '../../model.js';
import { answer, docsLinking, graphIndexOf, topJoined } from '../support.js';

const README = /(^|\/)readme\.(md|mdx)$/i;

/** The deepest folder holding every path ('' = the root). */
const folderOf = (paths: readonly string[]): string => paths.reduce((folder, path) => {
    let held = folder;
    while (held && !path.startsWith(`${held}/`)) held = dirOf(held);
    return held;
}, dirOf(paths[0] ?? ''));

export const docsExtractor: DossierExtractor = {
    id: 'why.docs', facet: 'why', needs: [],
    extract(scope, { graph }) {
        const index = graphIndexOf(graph);
        const readmes = new Map(index.files.map((f) => index.pathOf(f)).filter((p) => README.test(p)).map((p) => [dirOf(p), p]));
        let folder = folderOf(scope.paths);
        while (folder && !readmes.has(folder)) folder = dirOf(folder);
        const readme = readmes.get(folder);
        const linked = docsLinking(scope, graph).filter((p) => !isAdrCandidate(p) && p !== readme);
        const evidence: DossierEvidence[] = [
            ...linked.map((ref): DossierEvidence => ({ source: 'doc-mention', ref })),
            ...(readme ? [{ source: 'readme', ref: readme } as const] : []),
        ];
        return answer({
            facet: 'why', id: 'why.docs', basis: 'declared', weight: 0.8,
            params: { docs: topJoined(evidence.map((e) => e.ref)) }, evidence,
        });
    },
};
