import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { llmApi, dashboardApi, type LlmUsageStats, type LlmModelStatus, type LlmHealthResponse, type DashboardUsage, type UsageByKind } from '@/lib/builderforceApi';
import { useFormat } from "@/i18n/useFormat";
import { useMoneyFormat } from '@/lib/useMoneyFormat';
import { useErrorMessage } from '@/i18n/useErrorMessage';
import { costSourceNotes } from '@/lib/usageCostSource';
import { usePlanName } from '@/lib/usePlanName';
import { UsageCard, UsageFigure, UsageLabel, UsageRow, UsageRows, UsageStat, usageCardStyle } from '@/components/usage/UsageParts';

const KIND_META: Record<UsageByKind['kind'], { labelKey: 'kindCloud' | 'kindOnPrem' | 'kindWeb'; color: string }> = {
  cloud: { labelKey: 'kindCloud', color: 'var(--indigo-bright)' },
  'on-prem': { labelKey: 'kindOnPrem', color: 'var(--cyan-bright)' },
  web: { labelKey: 'kindWeb', color: 'var(--text-secondary)' },
};

const dot = (color: string): React.CSSProperties => ({ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0 });
const badge: React.CSSProperties = { fontWeight: 700, textTransform: 'uppercase', borderRadius: 'var(--radius-sm)' };

interface AttributionRow { totalTokens: number; requests: number; estimatedCostUsd: number }

/** The request and token figures every usage row ends with. */
function ReqTok({ requests, tokens }: { requests: number; tokens: number }) {
  const fmt = useFormat();
  const t = useTranslations('llmUsage');
  return (
    <>
      <UsageFigure>{t('reqCount', { count: fmt.compact(requests) })}</UsageFigure>
      <UsageFigure color="var(--cyan-bright)">{t('tokCount', { count: fmt.compact(tokens) })}</UsageFigure>
    </>
  );
}

/** One spend-attribution breakdown (per project / user / team / repo): a row per bucket, hidden when there are none. */
function AttributionCard<Row extends AttributionRow>({ title, subtitle, rows, rowKey, rowLabel, mono = false, fmtUsd }: {
  title: React.ReactNode;
  subtitle: React.ReactNode;
  rows: Row[];
  rowKey: (row: Row) => string | number;
  rowLabel: (row: Row) => string;
  /** Monospace labels (repo slugs). */
  mono?: boolean;
  fmtUsd: (n: number) => string;
}) {
  const t = useTranslations('llmUsage');
  if (rows.length === 0) return null;
  return (
    <UsageCard title={title} aside={subtitle}>
      <UsageRows>
        {rows.map((row) => (
          <UsageRow key={rowKey(row)}>
            <UsageLabel mono={mono}>{rowLabel(row)}</UsageLabel>
            <ReqTok requests={row.requests} tokens={row.totalTokens} />
            <UsageFigure color="var(--coral-bright)" minWidth={56}>{t('est', { cost: fmtUsd(row.estimatedCostUsd) })}</UsageFigure>
          </UsageRow>
        ))}
      </UsageRows>
    </UsageCard>
  );
}

export function LlmUsageContent() {
  const errorMessage = useErrorMessage();
  const fmt = useFormat();
  const t = useTranslations('llmUsage');
  const planName = usePlanName();
  const { formatCents } = useMoneyFormat();
  const fmtUsd = (n: number) => {
    if (n === 0) return formatCents(0, { maximumFractionDigits: 0 });
    if (n < 0.01) return `<${formatCents(1)}`;
    return formatCents(Math.round(n * 100));
  };
  const [usage, setUsage] = useState<LlmUsageStats | null>(null);
  const [health, setHealth] = useState<LlmHealthResponse | null>(null);
  const [models, setModels] = useState<LlmModelStatus[]>([]);
  const [loadingUsage, setLoadingUsage] = useState(true);
  const [loadingHealth, setLoadingHealth] = useState(true);
  const [errorUsage, setErrorUsage] = useState<string | null>(null);
  const [errorHealth, setErrorHealth] = useState<string | null>(null);
  const [poolTab, setPoolTab] = useState<'free' | 'pro'>('free');
  const [bySource, setBySource] = useState<DashboardUsage | null>(null);

  useEffect(() => {
    llmApi
      .usage()
      .then(setUsage)
      .catch((e: unknown) => setErrorUsage(errorMessage(e)))
      .finally(() => setLoadingUsage(false));

    // Cloud-vs-on-prem-vs-web breakdown with estimated cost (manager surface).
    dashboardApi.usage('week').then(setBySource).catch(() => { /* optional card */ });

    llmApi
      .health()
      .then(setHealth)
      .catch((e: unknown) => setErrorHealth(errorMessage(e)))
      .finally(() => setLoadingHealth(false));

    llmApi
      .models()
      .then((r) => setModels(r.configured ? r.data : []))
      .catch(() => {});
  }, [errorMessage]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Health / Provider Status */}
      <div style={usageCardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <div style={{ fontWeight: 600, fontSize: 14 }}>{t('providerStatus')}</div>
          {health && (
            <span
              style={{
                ...badge,
                fontSize: 11,
                padding: '3px 8px',
                background: health.status === 'ok' ? 'var(--surface-cyan-soft)' : 'var(--error-bg)',
                color: health.status === 'ok' ? 'var(--cyan-bright)' : 'var(--coral-bright)',
              }}
            >
              {health.status}
            </span>
          )}
          {loadingHealth && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('loading')}</span>}
        </div>

        {errorHealth && (
          <div style={{ fontSize: 12, color: 'var(--coral-bright)' }}>{errorHealth}</div>
        )}

        {health && (
          <>
            {/* Pool tabs */}
            <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
              {(['free', 'pro'] as const).map((pool) => (
                <button
                  key={pool}
                  type="button"
                  onClick={() => setPoolTab(pool)}
                  style={{
                    padding: '6px 14px',
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-subtle)',
                    background: poolTab === pool ? 'var(--surface-coral-soft)' : 'var(--bg-elevated)',
                    color: poolTab === pool ? 'var(--coral-bright)' : 'var(--text-secondary)',
                    cursor: 'pointer',
                    textTransform: 'capitalize',
                  }}
                >
                  {planName(pool)}
                </button>
              ))}
            </div>

            {/* Model list */}
            <UsageRows>
              {((poolTab === 'free' ? health.free : health.pro) ?? []).map((m) => (
                <UsageRow key={m.model} gap={10} style={{ opacity: m.available ? 1 : 0.5 }}>
                  <span style={dot(m.available ? 'var(--cyan-bright)' : 'var(--text-muted)')} />
                  <UsageLabel mono>{m.model}</UsageLabel>
                  {m.preferred && (
                    <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--coral-bright)' }}>
                      {t('preferred')}
                    </span>
                  )}
                  {!m.available && m.cooldownUntil && (
                    <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                      {t('cooldownUntil', { time: fmt.time(m.cooldownUntil) })}
                    </span>
                  )}
                  <span
                    style={{
                      ...badge,
                      fontSize: 10,
                      padding: '2px 6px',
                      background: m.available ? 'var(--surface-cyan-soft)' : 'var(--bg-base)',
                      color: m.available ? 'var(--cyan-bright)' : 'var(--text-muted)',
                    }}
                  >
                    {m.available ? t('available') : t('cooldown')}
                  </span>
                </UsageRow>
              ))}
            </UsageRows>

            <div style={{ marginTop: 10, fontSize: 11, color: 'var(--text-muted)' }}>
              {t('asOf', { when: fmt.dateTime(health.timestamp) })} ·{' '}
              {models.length > 0 ? t('modelsAvailable', { count: models.length }) : ''}
            </div>
          </>
        )}
      </div>

      {/* Usage stats */}
      {loadingUsage && (
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('loadingUsage')}</div>
      )}
      {errorUsage && (
        <div style={{ ...usageCardStyle, fontSize: 13, color: 'var(--coral-bright)' }}>
          {t('usageUnavailable', { error: errorUsage })}
        </div>
      )}
      {usage && (
        <>
          {/* Totals */}
          <div style={usageCardStyle}>
            <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 14 }}>{t('usageSummary')}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: 16 }}>
              <UsageStat label={t('totalRequests')} value={fmt.compact(usage.totalRequests)} color="var(--coral-bright)" />
              <UsageStat label={t('promptTokens')} value={fmt.compact(usage.promptTokens)} color="var(--cyan-bright)" />
              <UsageStat label={t('completionTokens')} value={fmt.compact(usage.completionTokens)} color="var(--text-secondary)" />
            </div>
          </div>

          {/* By source — CLOUD vs ON-PREM vs WEB, with estimated cost (7-day) */}
          {bySource && bySource.byKind.length > 0 && (
            <UsageCard title={t('bySource')} aside={t('estTotal', { total: fmtUsd(bySource.totals.estimatedCostUsd) })}>
              <UsageRows>
                {bySource.byKind.map((k) => {
                  const meta = KIND_META[k.kind];
                  return (
                    <UsageRow key={k.kind}>
                      <span style={dot(meta.color)} />
                      <UsageLabel>{t(meta.labelKey)}</UsageLabel>
                      <ReqTok requests={k.requests} tokens={k.totalTokens} />
                      <UsageFigure color={meta.color} minWidth={56}>{t('est', { cost: fmtUsd(k.estimatedCostUsd) })}</UsageFigure>
                    </UsageRow>
                  );
                })}
              </UsageRows>
              <div style={{ marginTop: 10, fontSize: 11, color: 'var(--text-muted)' }}>
                {costSourceNotes(bySource.byCostSource).map(({ key, values }) => t(key, values)).join(' ')}
              </div>
            </UsageCard>
          )}

          {/* By project / user / team / repo — spend attributed to each, rolling up to the account total above. */}
          {bySource && (
            <>
              <AttributionCard
                title={t('byProject')} subtitle={t('rollsUpTo', { total: fmtUsd(bySource.totals.estimatedCostUsd) })}
                rows={bySource.perProject} rowKey={(p) => p.projectId ?? 'none'} rowLabel={(p) => p.projectName} fmtUsd={fmtUsd}
              />
              <AttributionCard
                title={t('byUser')} subtitle={t('rollsUpTo', { total: fmtUsd(bySource.totals.estimatedCostUsd) })}
                rows={bySource.perUser} rowKey={(u) => u.userId ?? 'none'} rowLabel={(u) => u.userName} fmtUsd={fmtUsd}
              />
              <AttributionCard
                title={t('byTeam')} subtitle={t('rollsUpTo', { total: fmtUsd(bySource.totals.estimatedCostUsd) })}
                rows={bySource.perTeam} rowKey={(tm) => tm.teamId} rowLabel={(tm) => tm.teamName} fmtUsd={fmtUsd}
              />
              <AttributionCard
                title={t('byRepo')} subtitle={t('rollsUpTo', { total: fmtUsd(bySource.totals.estimatedCostUsd) })}
                rows={bySource.perRepo} rowKey={(r) => r.repoId} rowLabel={(r) => r.repoLabel} mono fmtUsd={fmtUsd}
              />
            </>
          )}

          {/* By integration / API key */}
          {usage.byCredential.length > 0 && (
            <UsageCard title={t('byCredential')}>
              <UsageRows>
                {usage.byCredential.map((credential) => (
                  <UsageRow key={`${credential.type}:${credential.id}`}>
                    <UsageLabel>{credential.name}</UsageLabel>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{credential.type === 'integration' ? t('byoIntegration') : t('apiKey')}</span>
                    <UsageFigure>{t('modelsCount', { count: fmt.compact(credential.modelCount) })}</UsageFigure>
                    <ReqTok requests={credential.requests} tokens={credential.tokens} />
                  </UsageRow>
                ))}
              </UsageRows>
            </UsageCard>
          )}

          {/* By model */}
          {usage.byModel && usage.byModel.length > 0 && (
            <UsageCard title={t('byModel')}>
              <UsageRows>
                {usage.byModel.map((m) => (
                  <UsageRow key={m.model}>
                    <UsageLabel mono>{m.model}</UsageLabel>
                    <ReqTok requests={m.requests} tokens={m.tokens} />
                  </UsageRow>
                ))}
              </UsageRows>
            </UsageCard>
          )}
        </>
      )}
    </div>
  );
}
