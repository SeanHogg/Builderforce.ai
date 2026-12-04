import { extractSymbols } from '@builderforce/code/parse';
import { CODE_BADGES } from '../../../codeNodes.js';
import type { DossierExtractor, DossierInputs, DossierScope } from '../../inputs.js';
import type { DossierEvidence } from '../../model.js';
import { answer, graphIndexOf, MAX_TEXT_READS, scopeFiles, scopeSymbols, topJoined } from '../support.js';

interface Exported { name: string; evidence: DossierEvidence }

const named = (name: string, path: string, line: number): Exported =>
    ({ name, evidence: { source: 'export', ref: path, ...(line > 0 ? { line } : {}), excerpt: name } });

/** The exported names: from symbol nodes where the graph holds them, else read from the files' text. */
async function exportedNames(scope: DossierScope, { graph, readText }: DossierInputs): Promise<Exported[]> {
    const index = graphIndexOf(graph);
    const symbols = scopeSymbols(scope, graph).filter((s) => s.badges?.exported !== 0);
    if (symbols.length > 0) return symbols.map((s) => named(s.label, index.pathOf(s), Number(s.badges?.line)));
    if (!readText) return [];
    const files = scopeFiles(scope, graph).filter((f) => Number(f.badges?.[CODE_BADGES.exports]) > 0).slice(0, MAX_TEXT_READS);
    const perFile = await Promise.all(files.map(async (file) => {
        const path = index.pathOf(file);
        const text = await readText(path);
        return text === undefined ? [] : extractSymbols(path, text).filter((s) => s.exported).map((s) => named(s.name, path, s.line));
    }));
    return perFile.flat();
}

export const exportsExtractor: DossierExtractor = {
    id: 'what.exports', facet: 'what', needs: [],
    async extract(scope, inputs) {
        const names = await exportedNames(scope, inputs);
        const stated = scope.node.kind === 'symbol' ? 0
            : scopeFiles(scope, inputs.graph).reduce((sum, f) => sum + (Number(f.badges?.[CODE_BADGES.exports]) || 0), 0);
        return answer({
            facet: 'what', id: 'what.exports', weight: 0.8,
            params: { names: topJoined([...new Set(names.map((n) => n.name))]), count: stated || names.length },
            evidence: names.map((n) => n.evidence),
        });
    },
};
