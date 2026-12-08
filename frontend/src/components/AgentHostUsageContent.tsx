import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { usageApi, type UsageSnapshot } from '@/lib/builderforceApi';
import { useFormat } from "@/i18n/useFormat";
import { useErrorMessage } from '@/i18n/useErrorMessage';
import { UsageStat, usageCardStyle } from '@/components/usage/UsageParts';

interface AgentHostUsageContentProps {
  agentHostId: number;
}

function BarFill({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  return (
    <div style={{ height: 6, borderRadius: 'var(--radius-sm)', background: 'var(--bg-elevated)', overflow: 'hidden' }}>
      <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 'var(--radius-sm)', transition: 'width 0.3s' }} />
    </div>
  );
}

export function AgentHostUsageContent({ agentHostId }: AgentHostUsageContentProps) {
  const errorMessage = useErrorMessage();
  const fmt = useFormat();
  const t = useTranslations('common.agentHostUsage');
  const [snapshots, setSnapshots] = useState<UsageSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);
    usageApi
      .list(agentHostId)
      .then(setSnapshots)
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [agentHostId, errorMessage]);

  if (loading) return <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('loading')}</div>;
  if (error) return <div style={{ ...usageCardStyle, color: 'var(--coral-bright)', fontSize: 13 }}>{t('error', { error })}</div>;

  // Aggregate totals from all snapshots
  const sum = (pick: (snap: UsageSnapshot) => number) => snapshots.reduce((total, snap) => total + pick(snap), 0);
  const maxContext = snapshots.reduce((m, x) => Math.max(m, x.contextWindowMax ?? 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Aggregate summary */}
      <div style={{ ...usageCardStyle, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <UsageStat label={t('inputTokens')} value={fmt.compact(sum((s) => s.inputTokens))} color="var(--coral-bright)" />
        <UsageStat label={t('outputTokens')} value={fmt.compact(sum((s) => s.outputTokens))} color="var(--cyan-bright)" />
        <UsageStat label={t('contextTokens')} value={fmt.compact(sum((s) => s.contextTokens))} color="var(--text-secondary)" />
        <UsageStat label={t('compactions')} value={String(sum((s) => s.compactionCount))} color="var(--text-muted)" />
      </div>

      {/* Per-snapshot rows */}
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
        {t('snapshots', { count: snapshots.length })}
      </div>
      {snapshots.length === 0 ? (
        <div style={{ ...usageCardStyle, fontSize: 13, color: 'var(--text-muted)', textAlign: 'center' }}>
          {t('none')}
        </div>
      ) : (
        snapshots.map((snap) => {
          const windowMax = snap.contextWindowMax ?? maxContext;
          const contextPct = windowMax > 0 ? Math.round((snap.contextTokens / windowMax) * 100) : 0;
          return (
            <div key={snap.id} style={usageCardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 10, fontSize: 11, color: 'var(--text-muted)' }}>
                <div style={{ fontFamily: 'var(--font-mono)', minWidth: 0, overflowWrap: 'anywhere' }}>{snap.sessionKey ?? '—'}</div>
                <div>{fmt.dateTime(snap.ts)}</div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 12 }}>
                <UsageStat label={t('input')} value={fmt.compact(snap.inputTokens)} color="var(--coral-bright)" size={15} labelSize={10} />
                <UsageStat label={t('output')} value={fmt.compact(snap.outputTokens)} color="var(--cyan-bright)" size={15} labelSize={10} />
                <UsageStat label={t('context')} value={fmt.compact(snap.contextTokens)} color="var(--text-secondary)" size={15} labelSize={10} />
              </div>
              {windowMax > 0 && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>
                    <span>{t('contextWindow')}</span>
                    <span>{t('contextOf', { percent: contextPct, max: fmt.compact(windowMax) })}</span>
                  </div>
                  <BarFill value={snap.contextTokens} max={windowMax} color="var(--cyan-bright)" />
                </div>
              )}
              {snap.compactionCount > 0 && (
                <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-muted)' }}>
                  {t('compactionsCount', { count: snap.compactionCount })}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
