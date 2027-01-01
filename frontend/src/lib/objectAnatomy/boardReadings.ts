/**
 * What the board alone can tell an anatomy, per kind: the verdicts of the engines that already own each rule.
 *
 * No rule is written here. The campaign checklist, the data contract, the metric set, the pipeline model and the release gate are
 * asked, and their answers are handed over in the shape the anatomy reads.
 */
import type { AnatomyKind, AnatomyReadingsByKind, SalesPipelineReadings } from '@builderforce/creation-canvas-contract';
import { releaseGateEvidence } from '@/components/creation-canvas/canvasReleaseEvidence';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { boardMetricReadings } from '@/lib/canvas/boardMetrics';
import { readDashboardWidgets } from '@/lib/canvasDashboard';
import { evaluateDataContract, normalizeDataContract } from '@/lib/canvasDataGovernance';
import { campaignJourney } from '@/lib/canvasMarketing';
import { metricSlug } from '@/lib/canvasMetrics';
import { normalizeExitCriteria, planGateVerdict } from '@/lib/canvasQa';
import { readPipelineModel, stageTotals } from '@/lib/canvasSalesPipeline';
import { tabularFromObject } from '@/lib/canvasTabularData';
import type { CanvasGraph } from './board';

type BoardReader<K extends AnatomyKind> = (node: CanvasObject, graph: CanvasGraph) => AnatomyReadingsByKind[K];

const emailCampaign: BoardReader<'emailCampaign'> = (node, { nodes }) => {
  // Who is asking decides whether they may send, which is not one of the anatomy's questions.
  const { checklist, sendReadiness } = campaignJourney(node, nodes, { persistence: 'server' });
  return { journey: { checklist, sendReadiness } };
};

const dataset: BoardReader<'dataset'> = ({ data }) => {
  const contract = normalizeDataContract(data.dataContract);
  if (!contract) return { contract: null };
  const source = tabularFromObject(data);
  // A card that holds no data yet has nothing to hold to a contract.
  if (!source.columns.length || !source.rows.length) return { contract };
  const violations = evaluateDataContract(source, contract, { fetchedAt: typeof data.fetchedAt === 'string' ? data.fetchedAt : null });
  const sampled = Number(data.rowCount) > source.rows.length;
  if (!sampled) return { contract, violations };
  // A sample can prove a fault in the values. It cannot prove there is none, and it says nothing about how many rows there are.
  const proven = violations.filter(({ rule }) => rule !== 'row-count');
  return proven.length ? { contract, violations: proven } : { contract };
};

const chart: BoardReader<'chart'> = ({ data }, { nodes }) => {
  // The flat legacy fields fold into two widgets over one series, so a series counts once however many widgets draw it.
  const drawn = new Set<unknown>();
  const series = readDashboardWidgets(data).flatMap((widget) => {
    if (!widget.series.length) return [{ id: widget.id, name: widget.title, points: widget.value ? 1 : 0 }];
    return widget.series.flatMap((entry) => {
      if (drawn.has(entry)) return [];
      drawn.add(entry);
      return [{ id: `${widget.id}:${entry.id}`, name: entry.name || widget.title, points: entry.values.length }];
    });
  });
  const metricId = typeof data.metricId === 'string' ? data.metricId.trim() : '';
  if (!metricId) return { series };
  const found = boardMetricReadings(nodes).find(({ definition }) => definition.id === metricId || definition.id === metricSlug(metricId));
  return { series, metric: { name: found?.definition.name ?? null, computed: !!found && found.error === null } };
};

/** A won or lost deal is finished, so a missing price no longer needs fixing (`pipelineTotals` draws the same line). */
const CLOSED_STAGES: ReadonlySet<string> = new Set(['won', 'lost']);

/** Shared with the loader: a board projected from the server is read exactly as the card's own is. */
export function pipelineReadings(data: Record<string, unknown>): SalesPipelineReadings {
  const model = readPipelineModel(data);
  // A deal in a stage the board does not list still stands somewhere.
  const stages = [...new Set([...model.stages, ...model.cards.map((card) => card.stage).filter(Boolean)])];
  return {
    stages: stages.map((stage) => {
      const { count, unpriced } = stageTotals(model, stage);
      return { stage, count, unpriced: CLOSED_STAGES.has(stage) ? 0 : unpriced };
    }),
    deals: model.cards.map((card) => ({ id: card.id, title: card.title, stage: card.stage, priced: !!card.valueCents })),
  };
}

const testPlan: BoardReader<'testPlan'> = (node, { nodes, edges }) =>
  ({ gate: { checks: planGateVerdict(normalizeExitCriteria(node.data.exitCriteria), releaseGateEvidence(node, nodes, edges)).checks } });

const BOARD_READERS: { readonly [K in AnatomyKind]?: BoardReader<K> } = {
  emailCampaign, dataset, chart, testPlan,
  salesPipeline: ({ data }) => pipelineReadings(data),
};

/** Everything the board can say about one object. Empty for a kind whose anatomy needs no engine. */
export function readBoardReadings(kind: string, node: CanvasObject, graph: CanvasGraph): AnatomyReadingsByKind[AnatomyKind] {
  const read = Object.hasOwn(BOARD_READERS, kind) ? BOARD_READERS[kind as AnatomyKind] as BoardReader<AnatomyKind> : undefined;
  return read?.(node, graph) ?? {};
}
