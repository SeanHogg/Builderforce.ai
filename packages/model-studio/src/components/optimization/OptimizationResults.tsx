import type { ContainerMeasurements } from '../../engine/containerTypes';
import { metrics, assessment, type OptimizationReport } from '../../engine/optimization';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';

export function OptimizationResults({ report, source }: { report: OptimizationReport; source: 'file' | 'trace' }) {
  const t = useStudioT('modelStudio.optimize');
  const decision = assessment(report);
  return (
    <div className="space-y-3">
      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
        <p>{t(source)} · {report.device} · {t(report.memoryKind)}</p>
        <p>{t('rows', { train: report.trainRows, count: report.evalRows })}</p>
      </div>
      <ComparisonTable baseline={report.baseline} retrieval={report.evidence?.retrieval} candidate={report.candidate} />
      <p role="status" style={{ borderInlineStart: '3px solid var(--coral-bright)', paddingInlineStart: 10 }}>{t(report.evidence && decision === 'qualityDrop' ? 'noGain' : decision)}</p>
      <p style={{ color: 'var(--text-secondary)' }}>{t('caution')}</p>
    </div>
  );
}

export function ComparisonTable({ baseline, retrieval, candidate }: {
  baseline: ContainerMeasurements; retrieval?: ContainerMeasurements; candidate: ContainerMeasurements;
}) {
  const { format } = useStudioHost();
  const t = useStudioT('modelStudio.optimize');
  return (
    <div style={{ overflowX: 'auto' }}>
      <table aria-label={t('compare')} style={{ width: '100%', textAlign: 'end', fontVariantNumeric: 'tabular-nums', borderSpacing: 8 }}>
        <thead>
          <tr><th scope="col" style={{ textAlign: 'start' }}>{t('metric')}</th>
            <th scope="col">{t('baseline')}</th>
            {retrieval && <th scope="col">{t('retrieval')}</th>}
            <th scope="col">{t(retrieval ? 'grounded' : 'candidate')}</th></tr>
        </thead>
        <tbody>
          {metrics.map(({ key, higher }) => {
            const base = baseline[key];
            const next = candidate[key];
            const control = retrieval?.[key] ?? base;
            const better = next !== undefined && base !== undefined && control !== undefined && (higher ? next > Math.max(base, control) : next < Math.min(base, control));
            const value = (n?: number) => n === undefined ? '—' : format.number(key === 'peakBytes' ? n / 1048576 : n, { maximumFractionDigits: key === 'rougeL' ? 4 : 2 });
            return (
              <tr key={key}>
                <th scope="row" style={{ textAlign: 'start', fontWeight: 500 }}>{t(key)}</th>
                <td>{value(base)}</td>
                {retrieval && <td>{value(control)}</td>}
                <td style={{ color: next === undefined || base === undefined || next === base ? 'inherit' : better ? 'var(--success)' : 'var(--warning)' }}>
                  {value(next)} {next === undefined || base === undefined ? '' : next === base ? '–' : next > base ? '↑' : '↓'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
