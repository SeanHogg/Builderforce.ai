import { describe, expect, it } from 'vitest';
import { connect, faultsOf, hopOf, objectOf, partOf, read, states } from '../testSupport.js';

const NOT_MEASURED = { state: 'not_measured' };

describe('a dataset', () => {
  const contract = { columns: [{ name: 'email', type: 'text', required: true }, { name: 'age', type: 'number' }] };
  const dataset = objectOf('dataset', { columns: ['email', { name: 'plan' }], rowCount: 1200, fileName: 'people.csv' });

  it('lists the stored columns and the ones only the contract names', () => {
    const reading = read(dataset, { readings: { contract, violations: [] } });
    expect(partOf(reading, 'columns')?.children?.map(({ id }) => id)).toEqual(['column:email', 'column:plan', 'column:age']);
    expect(states(reading)).toEqual({ contract_declared: 'pass', contract_holds: 'pass' });
    expect(faultsOf(reading)).toEqual([]);
  });

  it('points each violation at its column, and lets a warning advise without failing', () => {
    const violations = [{ severity: 'warning' as const, rule: 'unexpected-column', column: 'plan' }];
    const warned = read(dataset, { readings: { contract, violations } });
    expect(warned.checks[1]).toMatchObject({ state: 'fail', advisory: true, partId: 'column:plan', label: { key: 'creationCanvas.node.contractViolation_unexpected-column' } });
    expect(warned.state).toBe('pass');
    const failed = read(dataset, { readings: { contract, violations: [{ severity: 'error', rule: 'row-count' }] } });
    expect(failed.checks[1]).toMatchObject({ partId: 'contract' });
    expect(failed.state).toBe('fail');
  });

  it('tells "no contract" from "not looked at yet"', () => {
    expect(states(read(dataset, { readings: { contract: null } }))).toEqual({ contract_declared: 'fail', contract_holds: 'unknown' });
    expect(states(read(dataset))).toEqual({ contract_declared: 'unknown', contract_holds: 'unknown' });
  });

  it('measures the rows it took in, and feeds whatever reads it', () => {
    const others = [objectOf('chart', { sourceDatasetId: 'it' }, 'chart'), objectOf('table', {}, 'table')];
    const reading = read(dataset, { others, connections: [connect('it', 'table', 'data'), connect('it', 'chart', 'data')] });
    expect(hopOf(reading, 'source', 'it')).toEqual({ state: 'measured', count: 1200 });
    expect(hopOf(reading, 'it', 'chart')).toEqual(NOT_MEASURED);
    expect(reading.flow.nodes.map(({ id }) => id)).toEqual(['source', 'it', 'chart', 'table']);
  });

  it('regression: an unknown row count is not measured', () => {
    expect(hopOf(read(objectOf('dataset', { rows: [{ a: 1 }] })), 'source', 'it')).toEqual(NOT_MEASURED);
  });
});

describe('a chart', () => {
  const data = objectOf('dataset', {}, 'data');

  it('passes with a source, values and a metric that computes', () => {
    const chart = objectOf('chart', { sourceDatasetId: 'data', metricId: 'mrr' });
    const reading = read(chart, { others: [data], readings: { series: [{ id: 's', name: 'MRR', points: 3 }], metric: { name: 'MRR', computed: true } } });
    expect(states(reading)).toEqual({ has_source: 'pass', series_filled: 'pass', metric_resolves: 'pass' });
    expect(reading.flow.edges.map(({ from, to, measure }) => [from, to, measure])).toEqual([['data', 'metric', NOT_MEASURED], ['metric', 'it', NOT_MEASURED]]);
    expect(partOf(reading, 'source')).toMatchObject({ objectId: 'data' });
    expect(faultsOf(reading)).toEqual([]);
  });

  it('fails a chart with no source and nothing to draw, and asks for no metric when it names none', () => {
    const reading = read(objectOf('chart'), { readings: { series: [{ id: 's', name: '', points: 0 }] } });
    expect(states(reading)).toEqual({ has_source: 'fail', series_filled: 'fail' });
    expect(reading.flow.edges).toEqual([]);
  });

  it('says whether the metric is missing or cannot be calculated', () => {
    const chart = objectOf('chart', { metricId: 'mrr', sources: ['Finance'] });
    const detail = (metric: { name: string | null; computed: boolean }) => read(chart, { readings: { metric } }).checks.at(-1);
    expect(detail({ name: null, computed: false })).toMatchObject({ state: 'fail', detail: { key: 'objectAnatomy.detail.metric_missing', values: { metric: 'mrr' } } });
    expect(detail({ name: 'MRR', computed: false })).toMatchObject({ state: 'fail', detail: { key: 'objectAnatomy.detail.metric_uncomputable' } });
    expect(states(read(chart))).toEqual({ has_source: 'pass', series_filled: 'unknown', metric_resolves: 'unknown' });
  });
});

describe('a workflow', () => {
  const step = (id: string, label = id) => ({ id, label, kindName: { literal: 'agent' } });
  const edge = (source: string, target: string) => ({ id: `${source}-${target}`, source, target });
  const withGraph = (nodes: ReturnType<typeof step>[], edges: ReturnType<typeof edge>[]) =>
    read(objectOf('workflow'), { readings: { live: { definition: { nodes, edges } } } });

  it('reads its steps as parts and its edges as an uncounted flow', () => {
    const reading = withGraph([step('a', 'Read mail'), step('b')], [edge('a', 'b')]);
    expect(partOf(reading, 'step:a')).toMatchObject({ name: { literal: 'Read mail' }, detail: { literal: 'agent' } });
    expect(hopOf(reading, 'a', 'b')).toEqual(NOT_MEASURED);
    expect(reading.state).toBe('pass');
    expect(faultsOf(reading)).toEqual([]);
  });

  it('points a loop at the step it starts from and names the steps in it', () => {
    const reading = withGraph([step('a'), step('b'), step('c')], [edge('a', 'b'), edge('b', 'c'), edge('c', 'b')]);
    expect(reading.checks[0]).toMatchObject({ rule: 'no_cycle:0', state: 'fail', partId: 'step:b', detail: { values: { steps: { list: [{ literal: 'b' }, { literal: 'c' }] } } } });
    expect(reading.checks.slice(1).map(({ state }) => state)).toEqual(['pass', 'pass', 'pass']);
  });

  it('does not vouch for a rule the graph was too broken to test', () => {
    expect(states(withGraph([], []))).toEqual({ 'has_steps:0': 'fail', edges_connect: 'unknown', unique_steps: 'unknown', no_cycle: 'unknown' });
    expect(states(withGraph([step('a')], [edge('a', 'gone')]))).toEqual({ 'edges_connect:0': 'fail', has_steps: 'pass', unique_steps: 'pass', no_cycle: 'unknown' });
  });

  it('survives a repeated step id', () => {
    const reading = withGraph([step('a'), step('a')], []);
    expect(states(reading)).toMatchObject({ 'unique_steps:0': 'fail' });
    expect(faultsOf(reading)).toEqual([]);
  });

  it('is unknown until its definition is loaded', () => {
    expect(new Set(Object.values(states(read(objectOf('workflow')))))).toEqual(new Set(['unknown']));
  });
});

describe('a sales pipeline', () => {
  const readings = {
    stages: [{ stage: 'new', count: 2, unpriced: 1 }, { stage: 'Legal review', count: 0, unpriced: 0 }],
    deals: [{ id: '1', title: 'Acme', stage: 'new', priced: true }, { id: '2', title: 'Birch', stage: 'new', priced: false }],
  };

  it('stands each deal in its stage, and keeps a team’s own stage name', () => {
    const reading = read(objectOf('salesPipeline'), { readings });
    expect(partOf(reading, 'stage:new')?.children?.map(({ id }) => id)).toEqual(['deal:1', 'deal:2']);
    expect(partOf(reading, 'stage:new')?.name).toEqual({ key: 'creationCanvas.node.pipelineStage.new' });
    expect(partOf(reading, 'stage:Legal review')?.name).toEqual({ literal: 'Legal review' });
    expect(hopOf(reading, 'stage:new', 'stage:Legal review')).toEqual(NOT_MEASURED);
    expect(faultsOf(reading)).toEqual([]);
  });

  it('points an unpriced deal at its stage', () => {
    const reading = read(objectOf('salesPipeline'), { readings });
    expect(reading.checks).toEqual([
      expect.objectContaining({ rule: 'has_deals', state: 'pass' }),
      expect.objectContaining({ rule: 'priced:new', state: 'fail', partId: 'stage:new', detail: { key: 'creationCanvas.node.pipelineUnpriced', values: { count: 1 } } }),
    ]);
  });

  it('asks for no price when there are no deals', () => {
    expect(states(read(objectOf('salesPipeline'), { readings: { stages: [], deals: [] } }))).toEqual({ has_deals: 'fail', priced: 'unknown' });
    expect(states(read(objectOf('salesPipeline')))).toEqual({ has_deals: 'unknown', priced: 'unknown' });
  });
});
