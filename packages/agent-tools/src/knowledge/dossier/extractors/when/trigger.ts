import { CODE_BADGES } from '../../../codeNodes.js';
import type { DossierExtractor } from '../../inputs.js';
import type { DossierEvidence } from '../../model.js';
import { answer, badgeItems, graphIndexOf, scopeFiles, topJoined } from '../support.js';

const items = (found: Map<string, string[]>, matching: RegExp): Array<[string, string]> =>
    [...found].filter(([item]) => matching.test(item)).map(([item, paths]) => [item, paths[0]!]);

export const triggerExtractor: DossierExtractor = {
    id: 'when.trigger', facet: 'when', needs: [],
    extract(scope, { graph }) {
        const index = graphIndexOf(graph);
        const concurrency = badgeItems(scope, graph, CODE_BADGES.concurrency, ',');
        const commands = scopeFiles(scope, graph).filter((f) => Number(f.badges?.[CODE_BADGES.entry]) === 1).map((f) => index.pathOf(f));
        // One row per trigger kind: the kind, and what in the scope shows it.
        const kinds: Array<[kind: string, found: Array<[string, string]>, weight: number]> = [
            ['request', items(badgeItems(scope, graph, CODE_BADGES.routes, ';'), /./), 1],
            ['queue', items(concurrency, /queue/i), 0.9],
            ['cron', items(concurrency, /cron/i), 0.9],
            ['command', commands.map((p) => [p, p]), 0.8],
        ];
        return kinds.flatMap(([kind, found, weight]) => answer({
            facet: 'when', id: 'when.trigger', weight,
            params: { kind, detail: topJoined(found.map(([item]) => item)) },
            evidence: found.map(([item, path]): DossierEvidence => ({ source: 'entry-point', ref: path, excerpt: item })),
        }));
    },
};
