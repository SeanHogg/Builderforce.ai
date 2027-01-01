/**
 * The `/preview` harness: the ONE `KnowledgeGraphView` over the OrderService sample
 * (`orderFixture.ts`), full viewport. `npm run harness` builds it into one self-contained
 * HTML file; `npm run harness:dev` serves it.
 *
 * URL: `?band=code&method=<ref or method name>` opens focused on that method. The value is
 * only ever matched against the fixture's own refs; it is never written into the page.
 */

import { createRoot } from 'react-dom/client';
import { KnowledgeGraphView, setWorkerFactory, type KnowledgeGraphSource } from '../src/index';
import { buildPerfGraph } from '../src/perf/syntheticGraph';
import '../../design-system/src/tokens.css';
import '../../design-system/src/iconBar.css';
import '../src/tokens.css';
// The compute worker as a BLOB worker, as the VS Code webview registers it (`KnowledgeView.tsx`): a single-file page has no
// worker URL to load, and without the worker the view computes on the main thread.
import KnowledgeComputeWorker from '../src/compute/graphCompute.worker.ts?worker&inline';
import { orderGraph, orderSource } from './orderFixture';

setWorkerFactory(() => new KnowledgeComputeWorker() as never);

/** The fixture ref `?band=code&method=…` names (its exact ref, or a method's name), else nothing. */
function focusFromUrl(search: string): string[] | undefined {
    const q = new URLSearchParams(search);
    const method = q.get('method');
    if (q.get('band') !== 'code' || !method) return undefined;
    const hit = orderGraph().nodes.find((n) => n.ref === method || ((n.kind === 'method' || n.kind === 'function') && n.label === method));
    return hit ? [hit.ref] : undefined;
}

const mount = document.getElementById('root');
if (!mount) throw new Error('harness: index.html has no #root');

const initialFocus = focusFromUrl(window.location.search);
const parameters = new URLSearchParams(window.location.search);

/** The same large graph as the compute suite, surfaced through the regular async load path. */
function performanceSource(): KnowledgeGraphSource {
    const { graph } = buildPerfGraph();
    const wire = JSON.stringify(graph);
    return {
        async scopes() { return [{ rootId: graph.scope.rootId, packs: graph.scope.packs, title: graph.scope.rootId }]; },
        async load(rootId) {
            if (rootId !== graph.scope.rootId) return null;
            performance.mark('knowledge-graph:parse-start');
            const parsed = JSON.parse(wire) as typeof graph;
            performance.measure('knowledge-graph:parse', 'knowledge-graph:parse-start');
            performance.mark('knowledge-graph:arrived');
            return parsed;
        },
    };
}

createRoot(mount).render(
    <div style={{ position: 'fixed', inset: 0 }}>
        <KnowledgeGraphView
            source={parameters.get('fixture') === 'performance' ? performanceSource() : orderSource()}
            onOpenSource={(location) => console.info('openSource', location)}
            {...(initialFocus ? { initialFocus } : {})}
        />
    </div>,
);
