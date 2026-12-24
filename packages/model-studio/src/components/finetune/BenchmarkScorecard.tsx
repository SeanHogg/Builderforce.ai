/**
 * The benchmark result view, shared by both BenchmarkPanel modes: provenance, the metric tiles,
 * the accuracy bars, the loss drop (train mode only), the verdict + nudge (insights-everywhere)
 * and the generation sample. Split from `BenchmarkPanel` (moved from the frontend, UP-G006).
 */
import { useMemo, type ReactNode } from 'react';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import type { StudioBarDatum } from '../../host/uiKit';

/**
 * Unified scorecard rendered by both modes. Training-only fields are optional —
 * the "score a published model" path doesn't train, so it omits them and the UI
 * guards on their presence.
 */
export interface Scorecard {
  perplexity: number;
  bitsPerToken: number;
  top1Accuracy: number;
  topKAccuracy: number;
  topK: number;
  tokensPerSecond?: number;
  vocabSize: number;
  tokens: number;
  sample: string;
  // Train-mode only:
  trainSequences?: number;
  evalSequences?: number;
  initialTrainLoss?: number;
  finalTrainLoss?: number;
}

type Verdict = 'strong' | 'good' | 'weak';

/** Interpret perplexity against the random baseline (≈ vocab size). */
export function verdictFor(result: Scorecard): Verdict {
  const ratio = result.vocabSize > 0 ? result.perplexity / result.vocabSize : 1;
  if (ratio < 0.25) return 'strong';
  if (ratio < 0.6) return 'good';
  return 'weak';
}

/** True when training barely moved the loss — the actionable "underfit" signal (train mode only). */
export function underfit(result: Scorecard): boolean {
  if (result.initialTrainLoss == null || result.finalTrainLoss == null) return false;
  return result.finalTrainLoss >= result.initialTrainLoss - 0.05;
}

const VERDICT_BORDER: Record<Verdict, string> = {
  strong: 'var(--success)',
  good: 'var(--coral-bright)',
  weak: 'var(--warning)',
};

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-lg)', padding: '10px 12px', minWidth: 0 }}>
      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</div>
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.15rem', marginTop: 2 }}>{value}</div>
      {hint && <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 2 }}>{hint}</div>}
    </div>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: 4 }}>{children}</div>;
}

export function BenchmarkScorecard({ result }: { result: Scorecard }) {
  const { ui, format } = useStudioHost();
  const t = useStudioT('benchmark');

  const accuracyBars: StudioBarDatum[] = useMemo(() => [
    { key: 'top1', label: t('metric.top1'), value: result.top1Accuracy * 100, color: 'var(--coral-bright)' },
    { key: 'topk', label: t('metric.topK', { k: result.topK }), value: result.topKAccuracy * 100, color: 'var(--success-text)' },
  ], [result, t]);

  const verdict = verdictFor(result);
  const hasTraining = result.initialTrainLoss != null && result.finalTrainLoss != null;
  const showNudge = verdict === 'weak' || underfit(result);
  const nudge = underfit(result) ? t('nudge.underfit') : hasTraining ? t('nudge.weak') : t('nudge.weakScore');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
        {hasTraining
          ? t('heldOutNote', { train: result.trainSequences ?? 0, evalSeq: result.evalSequences ?? 0, tokens: result.tokens })
          : t('scoredNote', { tokens: result.tokens })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
        <Tile label={t('metric.perplexity')} value={result.perplexity.toFixed(2)} hint={t('metric.lowerBetter')} />
        <Tile label={t('metric.bitsPerToken')} value={result.bitsPerToken.toFixed(2)} hint={t('metric.lowerBetter')} />
        <Tile label={t('metric.throughput')} value={format.number(Math.round(result.tokensPerSecond ?? 0))} hint={t('unit.tokPerSec')} />
        <Tile label={t('metric.vocab')} value={format.number(result.vocabSize)} />
      </div>

      <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-lg)', padding: '12px 14px' }}>
        <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: 10, fontWeight: 600 }}>{t('accuracyTitle')}</div>
        <ui.BarChart data={accuracyBars} formatValue={(v) => `${v.toFixed(0)}%`} labelWidth={120} ariaLabel={t('accuracyTitle')} />
      </div>

      {hasTraining && (
        <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
          {t('lossDrop', {
            from: (result.initialTrainLoss ?? 0).toFixed(3),
            to: (result.finalTrainLoss ?? 0).toFixed(3),
            delta: ((result.initialTrainLoss ?? 0) - (result.finalTrainLoss ?? 0)).toFixed(3),
          })}
        </div>
      )}

      <div style={{ background: 'var(--bg-elevated)', borderLeft: `3px solid ${VERDICT_BORDER[verdict]}`, borderRadius: 'var(--radius-lg)', padding: '10px 14px' }}>
        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)' }}>{t(`verdict.${verdict}`)}</div>
        {showNudge && <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 4 }}>{nudge}</div>}
      </div>

      <div>
        <SectionLabel>{t('sampleLabel')}</SectionLabel>
        <div
          style={{
            fontFamily: 'var(--font-mono)', fontSize: '0.76rem', color: 'var(--text-primary)',
            background: 'var(--bg-deep)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '8px 10px',
            whiteSpace: 'pre-wrap', wordBreak: 'break-word',
          }}
        >
          {result.sample.trim() || t('sampleEmpty')}
        </div>
      </div>
    </div>
  );
}
