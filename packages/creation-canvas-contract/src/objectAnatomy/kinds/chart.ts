/** A chart: where its numbers come from, the metric it shows, and the series it draws. */
import { isAuthored } from '../../canvasAuthoringGates.js';
import { boundedFlow, chain, hop, neighboursOf, objectName } from '../flow.js';
import { check, connectedPart, MAX_CHILDREN, partOfFields, stateOf } from '../parts.js';
import { message, nameOr, textOf } from '../text.js';
import type { AnatomyFlowNode, AnatomyInput, AnatomyObject, ObjectAnatomy } from '../types.js';

/** The object whose rows feed the chart: the one it is bound to, or one connected into it by data. */
function sourceOf({ object, board }: AnatomyInput): AnatomyObject | undefined {
  const bound = board.objects.find((other) => other.id === object.data.sourceDatasetId);
  return bound ?? neighboursOf(board, object.id).find(({ incoming, connection }) => incoming && connection.kind === 'data')?.object;
}

/** Cited sources count: a chart typed in by hand with a reference still says where its numbers came from. */
const hasSource = (input: AnatomyInput): boolean => sourceOf(input) !== undefined || isAuthored(input.object.data.sources);

const metricName = ({ object, readings }: AnatomyInput<'chart'>) =>
  nameOr(readings?.metric?.name ?? object.data.metricId, message('part.metric'));

export const chartAnatomy: ObjectAnatomy<'chart'> = {
  parts(input) {
    const { object, board, readings } = input;
    const source = sourceOf(input);
    const series = readings?.series;
    return [
      partOfFields(object, 'source', 'link', ['sourceDatasetId', 'sources'],
        source ? { detail: objectName(source), filled: true, objectId: source.id } : {}),
      partOfFields(object, 'metric', 'target', ['metricId'], isAuthored(object.data.metricId) ? { detail: metricName(input) } : {}),
      partOfFields(object, 'axes', 'text', ['xAxisLabel', 'yAxisLabel']),
      partOfFields(object, 'series', 'data', ['widgets', 'chartValues', 'kpis'], series ? {
        filled: series.some(({ points }) => points > 0), detail: message('value.items', { count: series.length }),
        children: series.slice(0, MAX_CHILDREN).map((entry, index) => ({
          id: `series:${index}:${entry.id}`, icon: 'data' as const, filled: entry.points > 0,
          name: nameOr(entry.name, message('part.seriesNumber', { number: index + 1 })),
          detail: message('detail.points', { count: entry.points }),
        })),
      } : {}),
      partOfFields(object, 'description', 'text', ['summary', 'content']),
      ...connectedPart(object, board, new Set(source ? [source.id] : [])),
    ];
  },

  flow(input) {
    const { object } = input;
    const source = sourceOf(input);
    const nodes: AnatomyFlowNode[] = [
      source
        ? { id: source.id, label: objectName(source), kind: 'participant', partId: 'source', objectId: source.id }
        : { id: 'source', label: message('part.source'), kind: 'participant', partId: 'source' },
      ...(isAuthored(object.data.metricId) ? [{ id: 'metric', label: metricName(input), kind: 'participant', partId: 'metric' }] : []),
      { id: object.id, label: objectName(object), kind: 'participant', objectId: object.id },
    ];
    return boundedFlow(nodes, hasSource(input) ? chain(nodes.map(({ id }) => id), 'data') : nodes.slice(1, -1).map(({ id }) => hop(id, object.id, 'data')));
  },

  checks(input) {
    const { object, readings } = input;
    const metric = readings?.metric;
    const metricState = stateOf(metric && metric.name !== null && metric.computed);
    const why = metric?.name === null ? message('detail.metric_missing', { metric: textOf(object.data.metricId) })
      : metric?.computed === false ? message('detail.metric_uncomputable') : undefined;
    return [
      check('has_source', stateOf(hasSource(input)), { partId: 'source' }),
      check('series_filled', stateOf(readings?.series && readings.series.some(({ points }) => points > 0)), { partId: 'series' }),
      // A chart that names no metric is not held to one.
      ...(isAuthored(object.data.metricId) ? [check('metric_resolves', metricState, { partId: 'metric', ...(why ? { detail: why } : {}) })] : []),
    ];
  },
};
