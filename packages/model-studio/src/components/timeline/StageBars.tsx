/**
 * The journey's stage bars on one shared time axis (dataset → train → artifact → eval → register
 * → serve → route), each labelled with its duration, a failed stage drawn in the error token with
 * its error line, and the stage's metrics beneath. Plain flex geometry, no chart library: the bar's
 * left edge is its offset and its width its duration, both as a share of the journey.
 */
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import type { JourneyTimeline, StageRun } from './journeyTimeline';
import { durationText, metricLabel, metricText } from './metricLabels';

/** A bar never drops below this share of the track, so an instant stage stays visible. */
const MIN_BAR_PCT = 0.8;

function StageMetrics({ run }: { run: StageRun }) {
  const { format } = useStudioHost();
  const t = useStudioT('modelStudio');
  return (
    <dl style={{ margin: '6px 0 0', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 150px), 1fr))', gap: '4px 12px', fontSize: '0.72rem' }}>
      {run.metrics.map((metric) => (
        <div key={metric.key} style={{ minWidth: 0 }}>
          <dt style={{ color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{metricLabel(metric.key, t)}</dt>
          <dd style={{ margin: 0, color: metric.value === null ? 'var(--text-muted)' : 'var(--text-primary)', fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
            {metricText(metric.value, format, t)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function StageBars({ timeline }: { timeline: JourneyTimeline }) {
  const { format } = useStudioHost();
  const t = useStudioT('modelStudio');
  const total = Math.max(1, timeline.totalMs);

  return (
    <ol aria-label={t('timeline.barsLabel')} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {timeline.rows.map((row) => {
        const run = row.runs[0];
        const failed = !!run?.failed;
        return (
          <li key={row.stage} data-stage={row.stage} data-failed={failed ? 'true' : undefined} style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 600, fontSize: '0.8rem', color: failed ? 'var(--error-text)' : 'var(--text-primary)' }}>
                {t(`stage.${row.stage}`)}
                {failed && <span style={{ fontWeight: 500 }}>{` · ${t('timeline.failed')}`}</span>}
              </span>
              <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                {run ? durationText(run.durationMs, format, t) : t('timeline.notReached')}
                {row.runs.length > 1 && ` · ${t('timeline.runs', { count: row.runs.length })}`}
              </span>
            </div>
            <div aria-hidden="true" style={{ position: 'relative', height: 10, marginTop: 6, background: 'var(--bg-elevated)', borderRadius: 'var(--radius-sm)' }}>
              {run && (
                <div
                  style={{
                    position: 'absolute', top: 0, bottom: 0,
                    left: `${(run.offsetMs / total) * 100}%`,
                    width: `${Math.max(MIN_BAR_PCT, (run.durationMs / total) * 100)}%`,
                    maxWidth: `${100 - (run.offsetMs / total) * 100}%`,
                    background: failed ? 'var(--error)' : 'var(--coral-bright)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                />
              )}
            </div>
            {run?.error && <div role="alert" style={{ marginTop: 6, fontSize: '0.74rem', color: 'var(--error-text)', overflowWrap: 'anywhere' }}>{run.error}</div>}
            {run && run.missing.length > 0 && (
              <div style={{ marginTop: 4, fontSize: '0.72rem', color: 'var(--warning-text, var(--text-secondary))' }}>
                {t('timeline.missing', { keys: run.missing.map((k) => metricLabel(k, t)).join(', ') })}
              </div>
            )}
            {run && <StageMetrics run={run} />}
          </li>
        );
      })}
    </ol>
  );
}
