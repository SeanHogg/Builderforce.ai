import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Finding } from '@seanhogg/builderforce-memory/knowledge';
import { makeGraph } from '../../compute/testKit';
import { nodeIndex } from '../../graphModel';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import { WorkMeter } from '../../perf/deterministic/meter';
import type { DrillModel } from '../../surface/transit/useDrill';
import type { StageMap } from '../drill/useStageMap';
import { StageCard, type StageCardProps } from './StageCard';

const noStation = { stationOfKey: () => undefined } as unknown as StageMap;
const drill = { canEnter: () => ({ can: false, reason: 'deepest' }), loading: false } as unknown as DrillModel;

describe('StageCard reads', () => {
    it('regression: main thread reads nothing at settle (the card walks no graph; the wiring hands it the ONE index and findings)', () => {
        // The card mounts when a placement settles. It used to rebuild `nodeIndex(graph)` and a findings-by-id map there: a full walk
        // of the graph on the main thread, once per settle, on top of the wiring's own pair.
        const meter = new WorkMeter('main');
        const graph = meter.wrapGraph(makeGraph(40));
        const index = nodeIndex(graph);
        const findings = new Map<string, Finding>(graph.findings.map((f) => [f.id, f] as const));
        const mark = meter.mark();
        const props: StageCardProps = { cardKey: null, map: noStation, drill, index, findings, labels: L, narrow: false, type: 'source' };
        const view = render(<StageCard {...props} />);
        expect(view.container.innerHTML).toBe('');
        expect(meter.since(mark)).toBe(0);
    });
});
