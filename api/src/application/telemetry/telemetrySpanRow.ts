/**
 * The ONE mapping from an ingested span to a `telemetry_spans` row. Shared by the HTTP ingest
 * (`POST /api/telemetry/spans`, presentation/routes/telemetryRoutes.ts) and the in-process
 * Own Model span sink (application/modelArtifacts/ownModelSpanSink.ts), so a span written by
 * the API and one posted by a client land as the same row (docs/specs/own-model.md §4a).
 */
import { usdToMillicents } from '../../domain/shared/money';

/** A span's metric values: flat, JSON-safe scalars. */
export type SpanAttributes = Record<string, number | string | boolean>;

/** At most this many attribute keys are stored per span. */
export const SPAN_ATTRIBUTES_MAX_KEYS = 64;

/** The longest attribute key or string value the ingest admits (a metric, never a payload). */
export const SPAN_ATTRIBUTE_STRING_MAX = 1024;

export interface SpanInput {
  kind: string;
  traceId?: string | null;
  workflowId?: string | null;
  taskId?: string | null;
  agentRole?: string | null;
  description?: string | null;
  ts?: string | null;
  durationMs?: number | null;
  model?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  estimatedCostUsd?: number | null;
  error?: string | null;
  attributes?: SpanAttributes | null;
}

/** The first {@link SPAN_ATTRIBUTES_MAX_KEYS} attributes, or null when there are none. */
export function cappedSpanAttributes(attributes: SpanAttributes | null | undefined): SpanAttributes | null {
  if (!attributes) return null;
  const entries = Object.entries(attributes).slice(0, SPAN_ATTRIBUTES_MAX_KEYS);
  return entries.length > 0 ? Object.fromEntries(entries) : null;
}

export function telemetrySpanRow(
  tenantId: number,
  agentHostId: number | null,
  span: SpanInput,
  now: Date,
  fallbackTraceId: string | null = null,
) {
  return {
    tenantId,
    agentHostId,
    traceId:          span.traceId ?? fallbackTraceId ?? 'unknown',
    workflowId:       span.workflowId ?? null,
    taskId:           span.taskId ?? null,
    kind:             span.kind,
    agentRole:        span.agentRole ?? null,
    description:      span.description ?? null,
    durationMs:       span.durationMs != null ? Math.round(span.durationMs) : null,
    model:            span.model ?? null,
    inputTokens:      span.inputTokens ?? null,
    outputTokens:     span.outputTokens ?? null,
    // Store cost as millicents integer (avoids float precision issues)
    estimatedCostUsd: span.estimatedCostUsd != null ? usdToMillicents(span.estimatedCostUsd) : null,
    error:            span.error ?? null,
    attributes:       cappedSpanAttributes(span.attributes),
    ts:               span.ts ? new Date(span.ts) : now,
    createdAt:        now,
  };
}
