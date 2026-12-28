import { metrics, assessment, type OptimizationReport } from '../../engine/optimization';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';

export function OptimizationResults({ report, source }: { report: OptimizationReport; source: 'file' | 'trace' }) {
  const { format } = useStudioHost();
  const t = useStudioT('modelStudio.optimize');
  const decision = assessment(report);
  return (
    <div className="space-y-3">
      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
        <p>{t(source)} · {report.device} · {t(report.memoryKind)}</p>
        <p>{t('rows', { train: report.trainRows, count: report.evalRows })}</p>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table aria-label={t('compare')} style={{ width: '100%', textAlign: 'end', fontVariantNumeric: 'tabular-nums', borderSpacing: 8 }}>
          <thead>
            <tr><th scope="col" style={{ textAlign: 'start' }}>{t('metric')}</th>
              <th scope="col">{t('baseline')}</th>
              {report.evidence && <th scope="col">{t('retrieval')}</th>}
              <th scope="col">{t(report.evidence ? 'grounded' : 'candidate')}</th></tr>
          </thead>
          <tbody>
            {metrics.map(({ key, higher }) => {
              const base = report.baseline[key];
              const next = report.candidate[key];
              const control = report.evidence?.retrieval[key] ?? base;
              const better = higher ? next > Math.max(base, control) : next < Math.min(base, control);
              const value = (n: number) => format.number(key === 'peakBytes' ? n / 1048576 : n, { maximumFractionDigits: key === 'rougeL' ? 4 : 2 });
              return (
                <tr key={key}>
                  <th scope="row" style={{ textAlign: 'start', fontWeight: 500 }}>{t(key)}</th>
                  <td>{value(base)}</td>
                  {report.evidence && <td>{value(control)}</td>}
                  <td style={{ color: next === base ? 'inherit' : better ? 'var(--success)' : 'var(--warning)' }}>
                    {value(next)} {next === base ? '–' : next > base ? '↑' : '↓'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p role="status" style={{ borderInlineStart: '3px solid var(--coral-bright)', paddingInlineStart: 10 }}>{t(report.evidence && decision === 'qualityDrop' ? 'noGain' : decision)}</p>
      <p style={{ color: 'var(--text-secondary)' }}>{t('caution')}</p>
    </div>
  );
}
