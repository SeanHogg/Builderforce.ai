import { testTitles } from '../../algorithms/testIntent.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, graphIndexOf, MAX_TEXT_READS, reliance, topJoined } from '../support.js';

const TEST_FILE = /\.(test|spec)\.|(^|\/)__tests__\/|(^|\/)test_[^/]*\.py$/i;

export const testsExtractor: DossierExtractor = {
    id: 'why.tests', facet: 'why', needs: ['text'],
    async extract(scope, { graph, readText }) {
        const index = graphIndexOf(graph);
        const paths = [...new Set(reliance(scope, graph, 'in').map((r) => index.pathOf(r.node)))]
            .filter((p) => TEST_FILE.test(p)).slice(0, MAX_TEXT_READS);
        const files = await Promise.all(paths.map(async (path) => {
            const text = await readText?.(path);
            return { path, titles: text === undefined ? [] : testTitles(text, path) };
        }));
        const titles = files.flatMap((f) => f.titles);
        return answer({
            facet: 'why', id: 'why.tests', basis: 'declared', weight: 0.7,
            params: { titles: topJoined(titles), count: titles.length },
            evidence: files.filter((f) => f.titles.length > 0).map((f) => ({ source: 'test-name', ref: f.path, excerpt: f.titles[0]! })),
        });
    },
};
