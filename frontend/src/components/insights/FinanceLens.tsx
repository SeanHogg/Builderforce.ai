import { useProjects } from '@/lib/ProjectScopeContext';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { insightsApi, pmoApi, type FinanceInsights, type FinanceBudgetLine, type BudgetState, type Initiative } from '@/lib/builderforceApi';
import type { Project } from '@/lib/types';
import { usePmData } from '@/lib/pm/usePmData';
import { PmCard, PmEmpty, PmError, StatCard, ProgressBar } from '@/components/pm/pmShared';
import { Select } from '@/components/Select';
import { tableWrapStyle, tableStyle, theadRowStyle, thStyle, trStyle, tdStyle, tdMutedStyle } from '@/components/dataTableStyles';
import { TrendChart } from '@/components/charts/TrendChart';
import { BarChart } from '@/components/charts/BarChart';
import { KpiGrid } from './LensShell';
import dynamic from 'next/dynamic';
import { requiredSurface } from '@/components/recoverableSurface';

// Lazy: FinanceDashboardView -> WidgetCard -> useComponentDrill -> FinancePanelProvider
// -> financePanels -> FinanceLens is an import cycle, so it must not load eagerly.
const FinanceDashboardView = requiredSurface(() => dynamic(
  () => import('@/components/finance/FinanceDashboardView').then((m) => m.FinanceDashboardView),
  { ssr: false },
));
import { useInsightFormat } from './format';
import { useFormat } from "@/i18n/useFormat";
import { statusColor, type StatusToneMap } from '@/lib/statusTone';

/**
 * Resolve the compact scope-picker value ('tenant' | 'project:<id>' |
 * 'initiative:<uuid>') into the budget-create body's scope fields.
 */
function scopeBody(scope: string): { scopeKind: string; projectId?: number; initiativeId?: string } {
  if (scope.startsWith('project:')) return { scopeKind: 'project', projectId: Number(scope.slice(8)) };
  if (scope.startsWith('initiative:')) return { scopeKind: 'initiative', initiativeId: scope.slice(11) };
  return { scopeKind: 'tenant' };
}

const inputStyle: React.CSSProperties = {
  padding: '7px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)',
  background: 'var(--bg-base)', color: 'var(--text-primary)', fontSize: '0.83rem',
};
const btnStyle: React.CSSProperties = {
  padding: '7px 14px', borderRadius: 'var(--radius-md)', border: 'none', background: 'var(--accent)',
  color: 'var(--text-on-accent)', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer', whiteSpace: 'nowrap',
};

const STATUS_TONE: StatusToneMap<BudgetState> = {
  over: 'danger', forecast_over: 'warning', on_track: 'success', no_budget: 'neutral',
};

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function FinanceLens() {
  const { usd } = useInsightFormat();
  const fmt = useFormat();
  const t = useTranslations('insights');
  const [period, setPeriod] = useState(currentMonth());
  const [busy, setBusy] = useState(false);
  const [newLimit, setNewLimit] = useState('');
  const [budgetScope, setBudgetScope] = useState('tenant');
  const projects = useProjects();
  const [initiatives, setInitiatives] = useState<Initiative[]>([]);
  const { data, error, reload } = usePmData<FinanceInsights>(() => insightsApi.finance(period), [period]);

  // Scope options for a budget: workspace (tenant), a project, or an initiative.
  useEffect(() => {
    let alive = true;
    pmoApi.initiatives.list().then((i) => { if (alive) setInitiatives(i); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); reload(); } finally { setBusy(false); }
  };

  if (error) return <PmError message={error} />;
  if (!data) return <PmEmpty message={t('loading')} />;

  const statusLabel = (s: BudgetState) => t(`fin.status.${s}`);
  const lineProgress = (b: FinanceBudgetLine) => (b.limitUsd > 0 ? b.actualUsd / b.limitUsd : 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <input type="month" style={inputStyle} value={period} onChange={(e) => setPeriod(e.target.value || currentMonth())} aria-label={t('fin.period')} />
      </div>

      <KpiGrid>
        <StatCard label={t('fin.spend')} value={usd(data.totals.spendUsd)} sub={data.periodMonth} />
        <StatCard label={t('fin.forecast')} value={usd(data.totals.forecastUsd)} sub={t('fin.forecastSub')} />
        <StatCard label={t('fin.costPerPr')} value={usd(data.totals.costPerMergedPrUsd)} sub={t('fin.mergedRuns', { n: data.totals.mergedRuns })} />
        <StatCard label={t('fin.paidOverflow')} value={usd(data.totals.paidOverflowUsd)} sub={t('fin.paidOverflowSub')} />
        <StatCard label={t('fin.cacheRead')} value={fmt.number(data.totals.cacheReadTokens)} sub={t('fin.cacheReadSub')} />
      </KpiGrid>

      {/* The tenant's installed vertical preset dashboard. Each tile carries the
          widget pin control; with none installed it shows the Marketplace link. */}
      <PmCard title={t('fin.verticalDashboard')}>
        <div style={{ minWidth: 0, maxWidth: '100%' }}>
          <FinanceDashboardView />
        </div>
      </PmCard>

      <PmCard title={t('fin.spendOverTime')}>
        {data.daily.length === 0 || data.daily.every((d) => d.usd === 0) ? (
          <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>{t('fin.noSpend')}</span>
        ) : (
          <TrendChart
            labels={data.daily.map((d) => d.date.slice(5))}
            series={[{ key: 'spend', label: t('fin.spend'), values: data.daily.map((d) => d.usd) }]}
            area
            formatValue={(v) => usd(v)}
            ariaLabel={t('fin.spendOverTime')}
          />
        )}
      </PmCard>

      <PmCard
        title={t('fin.budgets')}
        action={
          <div style={{ display: 'flex', gap: 8, minWidth: 280, flexWrap: 'wrap' }}>
            <Select style={{ ...inputStyle, maxWidth: 190 }} value={budgetScope} onChange={(e) => setBudgetScope(e.target.value)} aria-label={t('fin.scope')}>
              <option value="tenant">{t('fin.scopeWorkspace')}</option>
              {projects.length > 0 && (
                <optgroup label={t('fin.scopeProjects')}>
                  {projects.map((p) => <option key={`p${p.id}`} value={`project:${p.id}`}>{p.name}</option>)}
                </optgroup>
              )}
              {initiatives.length > 0 && (
                <optgroup label={t('fin.scopeInitiatives')}>
                  {initiatives.map((i) => <option key={`i${i.id}`} value={`initiative:${i.id}`}>{i.name}</option>)}
                </optgroup>
              )}
            </Select>
            <input style={{ ...inputStyle, width: 130 }} type="number" min={0} placeholder={t('fin.monthlyLimit')} value={newLimit} onChange={(e) => setNewLimit(e.target.value)} />
            <button
              type="button" style={btnStyle} disabled={busy || !newLimit.trim()}
              onClick={() => run(async () => {
                await insightsApi.budgets.create({ ...scopeBody(budgetScope), periodMonth: period, limitUsd: Number(newLimit) });
                setNewLimit('');
                setBudgetScope('tenant');
              })}
            >
              {t('fin.setBudget')}
            </button>
          </div>
        }
      >
        {data.budgets.length === 0 ? (
          <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>{t('fin.noBudgets')}</span>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {data.budgets.map((b) => (
              <div key={b.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: '0.85rem' }}>
                  <span style={{ fontWeight: 600 }}>{b.scopeName}</span>
                  <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{usd(b.actualUsd)} / {usd(b.limitUsd)}</span>
                    <span style={{ color: statusColor(STATUS_TONE, b.status), fontWeight: 600, fontSize: '0.78rem' }}>{statusLabel(b.status)}</span>
                    <button
                      type="button" disabled={busy} title={t('common.delete')}
                      onClick={() => run(() => insightsApi.budgets.remove(b.id))}
                      style={{ ...btnStyle, background: 'transparent', color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)', padding: '3px 8px' }}
                    >
                      ×
                    </button>
                  </span>
                </div>
                <ProgressBar value={lineProgress(b)} />
              </div>
            ))}
          </div>
        )}
      </PmCard>

      <PmCard title={t('fin.byProject')}>
        {data.byProject.length === 0 ? (
          <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>{t('fin.noSpend')}</span>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <BarChart
              data={data.byProject.map((p) => ({ key: String(p.projectId), label: p.projectName, value: p.usd }))}
              formatValue={(v) => usd(v)}
              maxRows={8}
              labelWidth={140}
              ariaLabel={t('fin.byProject')}
            />
          <div style={tableWrapStyle}>
            <table style={tableStyle}>
              <thead><tr style={theadRowStyle}><th style={thStyle}>{t('fin.project')}</th><th style={thStyle}>{t('fin.spend')}</th></tr></thead>
              <tbody>
                {data.byProject.map((p) => (
                  <tr key={p.projectId} style={trStyle}>
                    <td style={tdStyle}>{p.projectName}</td>
                    <td style={tdMutedStyle}>{usd(p.usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        )}
      </PmCard>
    </div>
  );
}
