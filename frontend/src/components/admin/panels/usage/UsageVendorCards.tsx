import React from 'react';
import { useTranslations } from 'next-intl';
import type { VendorHealthRow, VendorHealthStatus } from '@/lib/adminApi';
import { statusColor, type StatusToneMap } from '@/lib/statusTone';
import { useAdminFormat } from '../../adminShared';
import type { VendorAggregate } from './usageAggregates';
import { useVendorHealthProbe } from './useVendorHealthProbe';

const VENDOR_HEALTH_TONE: StatusToneMap<VendorHealthStatus> = {
  ok: 'success',
  degraded: 'warning',
  down: 'danger',
  unconfigured: 'neutral',
};

/**
 * By-vendor summary cards with a manual health probe per vendor. `latest` is the
 * health row fetched on tab load; a manual probe's snapshot overrides it.
 */
export function UsageVendorCards({
  vendors,
  latest,
}: {
  vendors: VendorAggregate[];
  latest: Record<string, VendorHealthRow>;
}) {
  const { fmtDateTime, fmtNum } = useAdminFormat();
  const t = useTranslations('admin');
  const probe = useVendorHealthProbe();
  if (vendors.length === 0) return null;

  return (
    <div>
      <div className="health-label" style={{ marginBottom: 8 }}>{t('usage.byVendor')}</div>
      <div className="health-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
        {vendors.map((v) => {
          const fresh = probe.result[v.vendor];
          const last = latest[v.vendor];
          const health = fresh ?? last;
          const running = !!probe.running[v.vendor];
          const probeErr = probe.error[v.vendor];
          return (
            <div key={v.vendor} className="health-card">
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <div className="health-label" style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>{v.vendor}</div>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ fontSize: 11, padding: '2px 8px', opacity: running ? 0.6 : 1 }}
                  disabled={running}
                  onClick={() => probe.probe(v.vendor)}
                  title={t('usage.checkTooltip')}
                >
                  {running ? t('usage.checking') : t('usage.check')}
                </button>
              </div>
              <div className="health-value">{fmtNum(v.requests)}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {t('usage.vendorModelsTokens', { models: v.modelCount, tokens: fmtNum(v.totalTokens) })}
              </div>
              <div style={{ fontSize: 12, color: v.failoverCount > 0 ? 'var(--error-text)' : 'var(--text-muted)', fontWeight: v.failoverCount > 0 ? 600 : 400 }}>
                {t('usage.vendorFailoversRetries', { failovers: v.failoverCount, failoverDisplay: fmtNum(v.failoverCount), retries: fmtNum(v.retries) })}
              </div>
              {probeErr ? (
                <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 6 }}>{probeErr}</div>
              ) : health ? (
                <div style={{ marginTop: 6, fontSize: 12, color: statusColor(VENDOR_HEALTH_TONE, health.status), fontWeight: 600 }}>
                  {t('usage.vendorStatus', { status: health.status, ok: health.okCount, probed: health.probedCount })}
                  {health.latencyMs > 0 && (
                    <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}> · {health.latencyMs}ms</span>
                  )}
                  {!fresh && last?.createdAt && (
                    <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}> · {fmtDateTime(last.createdAt)}</span>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
