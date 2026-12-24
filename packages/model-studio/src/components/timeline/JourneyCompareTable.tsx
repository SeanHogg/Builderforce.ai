/**
 * The current journey against the previous artifact of the same lineage: one row per stage metric
 * both carry, with the signed change and its percentage. Neutral colouring — whether a change is
 * good depends on the metric (throughput up is good, latency up is not), so the table states it
 * and does not judge it. Scrolls horizontally on a narrow screen.
 */
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import type { MetricDelta } from './journeyTimeline';
import { metricLabel } from './metricLabels';

const cell = { padding: '6px 10px', textAlign: 'right' as const, fontVariantNumeric: 'tabular-nums' as const, whiteSpace: 'nowrap' as const };

export function JourneyCompareTable({ deltas }: { deltas: readonly MetricDelta[] }) {
  const { format } = useStudioHost();
  const t = useStudioT('modelStudio');
  const n = (value: number) => format.number(value, { maximumFractionDigits: 2 });
  const signed = (value: number) => (value > 0 ? `+${n(value)}` : n(value));

  if (deltas.length === 0) return <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>{t('compare.empty')}</p>;

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
        <caption style={{ textAlign: 'left', fontWeight: 600, padding: '0 0 6px', color: 'var(--text-primary)' }}>{t('compare.title')}</caption>
        <thead>
          <tr style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)' }}>
            <th scope="col" style={{ ...cell, textAlign: 'left' }}>{t('compare.stage')}</th>
            <th scope="col" style={{ ...cell, textAlign: 'left' }}>{t('compare.metric')}</th>
            <th scope="col" style={cell}>{t('compare.current')}</th>
            <th scope="col" style={cell}>{t('compare.previous')}</th>
            <th scope="col" style={cell}>{t('compare.delta')}</th>
          </tr>
        </thead>
        <tbody>
          {deltas.map((d) => (
            <tr key={`${d.stage}:${d.key}`} style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-primary)' }}>
              <td style={{ ...cell, textAlign: 'left' }}>{t(`stage.${d.stage}`)}</td>
              <td style={{ ...cell, textAlign: 'left' }}>{metricLabel(d.key, t)}</td>
              <td style={cell}>{n(d.current)}</td>
              <td style={cell}>{n(d.previous)}</td>
              <td style={cell}>{d.deltaPct === null ? signed(d.delta) : `${signed(d.delta)} (${d.deltaPct > 0 ? '+' : ''}${n(d.deltaPct)}%)`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
