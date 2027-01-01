import { describe, expect, it } from 'vitest';
import { anatomyDiagram, boundedFlow, hop, MAX_FLOW_NODES, measureOf } from './flow.js';
import { literal, resolveAnatomyText, valueText, type AnatomyTranslate } from './text.js';
import type { AnatomyFlow } from './types.js';

/** The key and its values, so a test sees exactly what would be looked up. */
const echo: AnatomyTranslate = (key, values) => (values ? `${key} ${JSON.stringify(values)}` : key);

const node = (id: string) => ({ id, label: literal(id), kind: 'participant' });

describe('measuring a hop', () => {
  it('regression: a count nobody took is not measured, and never zero', () => {
    for (const missing of [undefined, null, '', 'many', Number.NaN, -1, {}, true]) expect(measureOf(missing)).toEqual({ state: 'not_measured' });
    expect(hop('a', 'b', 'send').measure).toEqual({ state: 'not_measured' });
  });

  it('keeps a zero that was counted', () => {
    expect(measureOf(0)).toEqual({ state: 'measured', count: 0 });
    expect(measureOf('1,200')).toEqual({ state: 'measured', count: 1200 });
  });
});

describe('the diagram', () => {
  const flow: AnatomyFlow = {
    nodes: [{ ...node('a'), partId: 'p' }, { ...node('b'), objectId: 'o' }, node('c'), node('d')],
    edges: [hop('a', 'b', 'send', measureOf(4), literal('Sent')), hop('b', 'c', 'click', measureOf(0)), hop('c', 'd', 'visit', undefined, literal('Visited'))],
  };
  const diagram = anatomyDiagram(flow, echo, 'en');

  it('regression: an unmeasured hop says so and carries no count', () => {
    expect(diagram.edges[2]).toEqual({ from: 'c', to: 'd', kind: 'visit', measured: false, label: 'objectAnatomy.flow.labelNotMeasured {"label":"Visited"}' });
  });

  it('carries a count the renderer accepts, and words a counted zero', () => {
    expect(diagram.edges[0]).toMatchObject({ count: 4, measured: true, label: 'objectAnatomy.flow.labelCount {"label":"Sent","count":4}' });
    // The renderer takes counts of one or more.
    expect(diagram.edges[1]).toEqual({ from: 'b', to: 'c', kind: 'click', measured: true, label: 'objectAnatomy.flow.count {"count":0}' });
  });

  it('keeps what a step opens, and adds no source reference', () => {
    expect(diagram.nodes[0]).toEqual({ id: 'a', label: 'a', kind: 'participant', partId: 'p' });
    expect(diagram.nodes[1]).toEqual({ id: 'b', label: 'b', kind: 'participant', objectId: 'o' });
  });

  it('stays within the renderer’s limit and drops an edge to a node it cut', () => {
    const nodes = Array.from({ length: MAX_FLOW_NODES + 5 }, (_, index) => node(`n${index}`));
    const bounded = boundedFlow(nodes, [hop('n0', 'n1', 'x'), hop('n0', `n${MAX_FLOW_NODES + 1}`, 'x')]);
    expect(bounded.nodes).toHaveLength(MAX_FLOW_NODES);
    expect(bounded.edges).toHaveLength(1);
  });
});

describe('anatomy text', () => {
  it('says what a stored value is without printing its structure', () => {
    expect(valueText(['a', 'b'])).toEqual({ key: 'objectAnatomy.value.items', values: { count: 2 } });
    expect(valueText({ a: 1 })).toEqual({ key: 'objectAnatomy.value.set' });
    expect(valueText('  ')).toEqual({ key: 'objectAnatomy.value.empty' });
    expect(valueText(0.1 + 0.2)).toEqual({ literal: '0.3' });
    expect(valueText('2026-03-01')).toEqual({ date: '2026-03-01' });
  });

  it('writes a date and a list the way the language does', () => {
    expect(resolveAnatomyText({ date: '2026-03-01' }, echo, 'en')).toBe('Mar 1, 2026');
    expect(resolveAnatomyText({ join: 'sentences', list: [literal('一。'), literal('二。')] }, echo, 'zh')).toBe('一。二。');
    expect(resolveAnatomyText({ join: 'items', list: [literal('A'), literal('B')] }, echo, 'en')).toBe('A, B');
  });

  it('resolves a message used as another message’s value', () => {
    expect(resolveAnatomyText({ key: 'outer', values: { name: { key: 'inner' } } }, echo, 'en')).toBe('outer {"name":"inner"}');
  });
});
