import { expect, it } from 'vitest';
import { A, WITHHELD, cyclicFixture } from '../../explorer/explorerFixture';
import { nodeAccess, withheldCount } from '../../explorer/nodeQuery';
import { surface as codec } from '../codecs/graph';
import { ComputeStore } from '../store';
import { surface } from './surface';

it('reuses the resident surface reading until the projection changes', () => {
    const store = new ComputeStore();
    store.adopt(1, cyclicFixture());
    const task = surface(store, { graph: 1, changed: [] });
    task.step();
    const raw = task.result();
    expect(raw.withheld).toEqual([WITHHELD]);

    const graph = cyclicFixture();
    codec.decode(raw, { graph, changed: [] });
    expect(nodeAccess(graph, WITHHELD)).toBe('restricted');
    expect(withheldCount(graph)).toBe(1);

    const revised = { ...graph, nodes: graph.nodes.filter(node => node.ref !== A) };
    expect(nodeAccess(revised, A)).toBe('restricted');
    expect(withheldCount(revised)).toBe(2);
});
