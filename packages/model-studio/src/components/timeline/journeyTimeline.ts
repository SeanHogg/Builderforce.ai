/**
 * The pipeline performance timeline, as data (docs/specs/own-model.md §4a read side). Pure: the
 * spans of ONE Own Model journey (`GET /api/telemetry/spans?traceId=`) become stage rows in the
 * `OWN_MODEL_STAGES` order with their offset and duration on the journey's own clock, their
 * failure, and their required metrics (a missing key is listed, never invented). Two journeys
 * compare metric by metric. `pipeline-bench` reads the same spans for its budgets.
 */
import { MISSING_METRICS_ATTRIBUTE, OWN_MODEL_STAGES, type MetricValue, type OwnModelStage } from '@builderforce/model-artifact';
import type { ModelArtifactView, TelemetrySpanRow } from '../../client';

export interface StageMetric {
  key: string;
  /** null when the span did not carry the key. */
  value: MetricValue | null;
}

export interface StageRun {
  stage: OwnModelStage;
  /** Milliseconds from the journey start to this span's start. */
  offsetMs: number;
  durationMs: number;
  failed: boolean;
  error: string | null;
  ts: string;
  /** The stage's required metrics, in registry order, then any extra keys the span carried. */
  metrics: StageMetric[];
  /** Required keys the span says it finished without (`missingMetrics`), plus any absent here. */
  missing: string[];
}

export interface StageRow {
  stage: OwnModelStage;
  /** Latest first. Empty when the journey never reached the stage. */
  runs: StageRun[];
}

export interface JourneyTimeline {
  rows: StageRow[];
  /** Milliseconds from the first span's start to the last span's end; 0 for an empty journey. */
  totalMs: number;
  failedStages: OwnModelStage[];
}

const KIND_PREFIX = 'own_model.';
const STAGE_IDS = new Set<string>(OWN_MODEL_STAGES.map((s) => s.id));

function stageOf(kind: string): OwnModelStage | null {
  if (!kind.startsWith(KIND_PREFIX)) return null;
  const id = kind.slice(KIND_PREFIX.length);
  return STAGE_IDS.has(id) ? (id as OwnModelStage) : null;
}

function missingFrom(attributes: Record<string, MetricValue>, required: readonly string[]): string[] {
  const listed = attributes[MISSING_METRICS_ATTRIBUTE];
  const declared = typeof listed === 'string' ? listed.split(',').map((k) => k.trim()).filter(Boolean) : [];
  const absent = required.filter((key) => !(key in attributes));
  return [...new Set([...declared, ...absent])];
}

export function buildJourneyTimeline(spans: readonly TelemetrySpanRow[]): JourneyTimeline {
  const timed = spans
    .map((span) => ({ span, stage: stageOf(span.kind), start: Date.parse(span.ts) }))
    .filter((s): s is { span: TelemetrySpanRow; stage: OwnModelStage; start: number } => s.stage !== null && Number.isFinite(s.start));
  const origin = timed.length > 0 ? Math.min(...timed.map((s) => s.start)) : 0;
  const end = timed.length > 0 ? Math.max(...timed.map((s) => s.start + Math.max(0, s.span.durationMs ?? 0))) : 0;

  const rows: StageRow[] = OWN_MODEL_STAGES.map((entry) => {
    const runs = timed
      .filter((s) => s.stage === entry.id)
      .sort((a, b) => b.start - a.start)
      .map(({ span, start }): StageRun => {
        const attributes = span.attributes ?? {};
        const extra = Object.keys(attributes).filter((key) => key !== MISSING_METRICS_ATTRIBUTE && !entry.requiredMetrics.includes(key)).sort();
        return {
          stage: entry.id,
          offsetMs: start - origin,
          durationMs: Math.max(0, span.durationMs ?? 0),
          failed: !!span.error,
          error: span.error ?? null,
          ts: span.ts,
          metrics: [...entry.requiredMetrics, ...extra].map((key) => ({ key, value: key in attributes ? attributes[key]! : null })),
          missing: missingFrom(attributes, entry.requiredMetrics),
        };
      });
    return { stage: entry.id, runs };
  });

  return {
    rows,
    totalMs: Math.max(0, end - origin),
    failedStages: rows.filter((row) => row.runs.some((run) => run.failed)).map((row) => row.stage),
  };
}

export interface MetricDelta {
  stage: OwnModelStage;
  key: string;
  current: number;
  previous: number;
  delta: number;
  /** null when the previous value is 0 (no meaningful percentage). */
  deltaPct: number | null;
}

/** The latest run's numeric metrics of each stage, plus its duration as `durationMs`. */
function latestNumbers(timeline: JourneyTimeline): Map<string, { stage: OwnModelStage; key: string; value: number }> {
  const out = new Map<string, { stage: OwnModelStage; key: string; value: number }>();
  for (const row of timeline.rows) {
    const run = row.runs[0];
    if (!run) continue;
    out.set(`${row.stage}:durationMs`, { stage: row.stage, key: 'durationMs', value: run.durationMs });
    for (const metric of run.metrics) {
      if (typeof metric.value === 'number' && Number.isFinite(metric.value)) out.set(`${row.stage}:${metric.key}`, { stage: row.stage, key: metric.key, value: metric.value });
    }
  }
  return out;
}

/** Per stage, per numeric metric both journeys carry: current, previous and the change. */
export function compareJourneys(current: JourneyTimeline, previous: JourneyTimeline): MetricDelta[] {
  const before = latestNumbers(previous);
  const deltas: MetricDelta[] = [];
  for (const [id, now] of latestNumbers(current)) {
    const then = before.get(id);
    if (!then) continue;
    const delta = now.value - then.value;
    deltas.push({ stage: now.stage, key: now.key, current: now.value, previous: then.value, delta, deltaPct: then.value === 0 ? null : (delta / Math.abs(then.value)) * 100 });
  }
  return deltas;
}

/** What makes two artifacts versions of the same model: the format and the base they start from. */
export function lineageKey(artifact: ModelArtifactView): string {
  return `${artifact.format}|${artifact.baseHfRepo ?? artifact.baseArtifactId ?? artifact.adapterOf ?? ''}`;
}

/**
 * The artifact this one is compared with: the latest one created BEFORE it with the same lineage.
 * This stands in for "the previous artifact of the same tenant model" until the API exposes a
 * tenant model's slug history (the register route re-points a slug but keeps no list).
 */
export function previousArtifactOf(artifacts: readonly ModelArtifactView[], artifact: ModelArtifactView): ModelArtifactView | null {
  const key = lineageKey(artifact);
  const at = Date.parse(artifact.createdAt);
  return artifacts
    .filter((a) => a.id !== artifact.id && lineageKey(a) === key && Date.parse(a.createdAt) < at)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] ?? null;
}
