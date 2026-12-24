/**
 * Labels and value text for timeline metrics. Every required key of every stage has a catalog
 * label (`modelStudio.metric.<key>`), as do the eval metric values and `durationMs`; a key a span
 * carries beyond those (a new eval metric) shows as its own name rather than a missing-key string.
 */
import { OWN_MODEL_STAGES, type MetricValue } from '@builderforce/model-artifact';
import type { StudioFormat, StudioTranslate } from '../../host/ModelStudioHost';

export const LABELLED_METRIC_KEYS: ReadonlySet<string> = new Set([
  ...OWN_MODEL_STAGES.flatMap((s) => s.requiredMetrics),
  'exact', 'rougeL', 'perplexity', 'judge', 'durationMs',
]);

export function metricLabel(key: string, t: StudioTranslate): string {
  return LABELLED_METRIC_KEYS.has(key) ? t(`metric.${key}`) : key;
}

export function metricText(value: MetricValue | null, format: StudioFormat, t: StudioTranslate): string {
  if (value === null) return t('timeline.notRecorded');
  if (typeof value === 'boolean') return value ? t('common.yes') : t('common.no');
  if (typeof value === 'number') return format.number(value, { maximumFractionDigits: 2 });
  return value;
}

/** A duration on the journey's clock: ms under a second, else seconds, else minutes. */
export function durationText(ms: number, format: StudioFormat, t: StudioTranslate): string {
  if (ms < 1000) return t('timeline.ms', { value: format.number(Math.round(ms)) });
  if (ms < 60_000) return t('timeline.seconds', { value: format.number(ms / 1000, { maximumFractionDigits: 1 }) });
  return t('timeline.minutes', { value: format.number(ms / 60_000, { maximumFractionDigits: 1 }) });
}
