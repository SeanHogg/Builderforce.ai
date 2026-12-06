import { Select } from '@/components/Select';
import { Icon } from '@/components/ui/Icon';

import { useState, useEffect, useCallback } from 'react';
import {
  updateAgent,
  deleteAgent,
  ensureWorkforceAgentBridge,
  fetchAgentPerf,
  type AgentPricingModel,
  type AgentPerfRollup,
} from '@/lib/api';
import type { PublishedAgent } from '@/lib/types';
import { centsToDecimalString } from '@builderforce/spend-contract';
import { canDeleteAgent, isAgentOwner } from '@/lib/agentPermissions';
import { useTranslations } from 'next-intl';
import { CapabilitiesContent } from '@/components/CapabilitiesContent';
import { useConfirm } from '@/components/ConfirmProvider';
import PersonalitySummary from '@/components/PersonalitySummary';
import PersonalityUsagePanel from '@/components/PersonalityUsagePanel';
import { useAssignedRoles } from '@/lib/useAssignedRoles';
import { PanelWidthControl, resolvePanelWidth, usePanelWidth, type PanelWidth } from '@/components/panelWidthControl';
import { PanelCloseButton } from '@/components/PanelCloseButton';
import {
  CloudAgentDetailsFields,
  CloudAgentRuntimeFields,
  CloudAgentPersonalityFields,
  cloudAgentFormToInput,
  inputStyle,
  labelStyle,
  type CloudAgentFormState,
} from './CloudAgentFormFields';
import { runtimeSurfaceChoice, useRuntimeSurfaceRefusal } from './RuntimeSurfaceSelect';
import { faultText } from '@/lib/apiClient';
/**
 * Manage an existing cloud agent in a right-side drawer (matches the remote
 * AgentHost slide-out). Replaces the cramped edit modal and folds the old
 * publish/price modal in as a tab. Capabilities (Skills/Personas/Content) are
 * assigned to the agent's canonical, project-independent identity, so they
 * follow it into any context — IDE, Workflow, on-prem or cloud.
 */

export type CloudAgentPanelTab = 'details' | 'runtime' | 'personality' | 'capabilities' | 'pricing' | 'performance';

/** Tabs shown to everyone. Details/Runtime/Personality split the old crowded
 *  "Details" tab into three focused sections. Labels resolve via `cloudAgentForm.tab.*`. */
const BASE_TAB_IDS: CloudAgentPanelTab[] = ['details', 'runtime', 'personality', 'capabilities', 'pricing'];
/** Owner-only insight tab (gap [1247]) — appended only when the viewer owns the agent. */
const OWNER_PERF_TAB_ID: CloudAgentPanelTab = 'performance';

const panelOverlayStyle: React.CSSProperties = { position: 'fixed', inset: 0, zIndex: 9998 };
const panelDrawerBaseStyle: React.CSSProperties = {
  position: 'fixed', top: 0, right: 0, bottom: 0, maxWidth: '100%',
  borderLeft: '1px solid var(--border-subtle)', boxShadow: '-8px 0 24px rgba(0,0,0,0.2)',
  zIndex: 9999, display: 'flex', flexDirection: 'column', background: 'var(--bg-base)',
};
const btnPrimary: React.CSSProperties = { padding: '8px 16px', fontSize: 13, fontWeight: 600, background: 'var(--accent)', color: 'var(--text-on-accent)', border: 'none', borderRadius: 'var(--radius-md)', cursor: 'pointer' };
const btnSubtle: React.CSSProperties = { padding: '6px 12px', fontSize: 12, fontWeight: 600, background: 'var(--bg-elevated)', color: 'var(--text-strong)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', cursor: 'pointer' };

function formatLatency(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`;
}

/** One labelled metric tile on the owner-only Performance tab (gap [1247]). */
function PerfStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="text-gray-100" style={{ padding: '12px 14px', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', background: 'var(--bg-elevated)' }}>
      <div style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{label}</div>
      <div style={{ fontSize: 'var(--font-size-card-title)', fontWeight: 700, marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--muted)', marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

function formFromAgent(a: PublishedAgent): CloudAgentFormState {
  return {
    id: a.id,
    name: a.name,
    title: a.title,
    bio: a.bio,
    skills: (a.skills ?? []).join(', '),
    baseModel: a.base_model === 'builderforce-default' ? '' : a.base_model,
    runtimeSupport: a.runtime_support ?? 'cloud',
    preferredRuntime: (a.preferred_runtime as 'cloud' | 'host') ?? 'cloud',
    // NULL is 'Automatic', not 'durable': an existing agent that never chose a surface
    // must keep meaning "let the server pick", or opening the panel would silently pin it.
    // A legacy 'container' reads as the one cloud runtime it now runs on.
    runtimeSurface: runtimeSurfaceChoice(a.runtime_surface),
    psychometric: a.psychometric ?? undefined,
  };
}

export interface CloudAgentSlideOutPanelProps {
  agent: PublishedAgent;
  open: boolean;
  onClose: () => void;
  tenantId?: number;
  initialTab?: CloudAgentPanelTab;
  /** Called after a save/publish so the parent list can refresh. */
  onSaved: () => void;
  onDeleted: (id: string) => void;
}

export function CloudAgentSlideOutPanel({
  agent,
  open,
  onClose,
  tenantId,
  initialTab = 'details',
  onSaved,
  onDeleted,
}: CloudAgentSlideOutPanelProps) {
  const t = useTranslations('cloudAgentForm');
  const tc = useTranslations('common');
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState<CloudAgentPanelTab>(initialTab);
  const [form, setForm] = useState<CloudAgentFormState>(() => formFromAgent(agent));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { effectiveWidth, showControl: showWidthControl, chooseWidth } = usePanelWidth('cloud-agent', 'wide');

  // The workspace job-role(s) this agent is pinned to (Workforce → Roles). Shown
  // in the header so the panel surfaces the assignment, not just its identity.
  const assignedRoles = useAssignedRoles(agent.id);

  // Canonical (project-less) identity id — the scopeId for per-agent capabilities.
  const [bridgeId, setBridgeId] = useState<number | null>(null);
  const [bridgeError, setBridgeError] = useState('');

  // Pricing sub-state
  const [priceDollars, setPriceDollars] = useState('0');
  const [pricingModel, setPricingModel] = useState<AgentPricingModel>('flat_fee');
  const [priceUnit, setPriceUnit] = useState('');

  // Owner-only performance + feedback (gap [1247]). The panel SELF-GATES on the
  // shared isAgentOwner rule (no prop-drilled canSeePerf) and only fetches/renders
  // the rollup for the agent's owner — the backend 404s for anyone else anyway.
  const owner = isAgentOwner(agent, tenantId);
  const TABS: { id: CloudAgentPanelTab; label: string }[] = (owner ? [...BASE_TAB_IDS, OWNER_PERF_TAB_ID] : BASE_TAB_IDS)
    .map((id) => ({ id, label: t(`tab.${id}`) }));
  const [perf, setPerf] = useState<AgentPerfRollup | null>(null);
  const [perfError, setPerfError] = useState('');

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setForm(formFromAgent(agent));
    setPriceDollars(centsToDecimalString(agent.price_cents));
    setPricingModel(agent.pricing_model ?? 'flat_fee');
    setPriceUnit(agent.price_unit ?? '');
    setError('');
  }, [open, agent, initialTab]);

  // Resolve the canonical identity once the panel opens, so the Capabilities
  // tab can assign skills/personas against it.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBridgeError('');
    ensureWorkforceAgentBridge(agent.id)
      .then((id) => { if (!cancelled) setBridgeId(id); })
      .catch((e) => { if (!cancelled) setBridgeError(faultText(e, t('errLoadCapabilities'))); });
    return () => { cancelled = true; };
  }, [open, agent.id]);

  // Load the owner-only perf rollup lazily when the Performance tab is opened.
  useEffect(() => {
    if (!open || !owner || activeTab !== 'performance') return;
    let cancelled = false;
    setPerf(null);
    setPerfError('');
    fetchAgentPerf(agent.id)
      .then((r) => { if (!cancelled) setPerf(r); })
      .catch((e) => { if (!cancelled) setPerfError(faultText(e, t('errLoadPerformance'))); });
    return () => { cancelled = true; };
  }, [open, owner, activeTab, agent.id]);

  // Same cached readiness/entitlement the picker disables on, so the save cannot
  // disagree with what the option said. Null unless it is a hard refusal.
  const surfaceRefusal = useRuntimeSurfaceRefusal(form.runtimeSurface);
  const saveDetails = useCallback(async () => {
    if (!form.name.trim()) { setError(t('errNameRequired')); return; }
    if (surfaceRefusal) { setError(surfaceRefusal); return; }
    setSaving(true); setError('');
    try {
      await updateAgent(agent.id, cloudAgentFormToInput(form));
      onSaved();
    } catch (e) {
      setError(faultText(e, t('errSaveFailed')));
    } finally {
      setSaving(false);
    }
  }, [agent.id, form, onSaved, surfaceRefusal, t]);

  const savePricing = useCallback(async (publish: boolean) => {
    setSaving(true); setError('');
    const priceCents = Math.max(0, Math.round(parseFloat(priceDollars || '0') * 100));
    try {
      await updateAgent(agent.id, {
        published: publish,
        priceCents,
        pricingModel,
        priceUnit: pricingModel === 'consumption' ? (priceUnit.trim() || 'request') : null,
      });
      onSaved();
    } catch (e) {
      setError(faultText(e, t('errSaveFailed')));
    } finally {
      setSaving(false);
    }
  }, [agent.id, priceDollars, pricingModel, priceUnit, onSaved]);

  const remove = useCallback(async () => {
    if (!(await confirm(tc('deleteCloudAgentConfirm', { name: agent.name })))) return;
    setSaving(true);
    try {
      await deleteAgent(agent.id);
      onDeleted(agent.id);
      onClose();
    } catch (e) {
      setError(faultText(e, t('errDeleteFailed')));
      setSaving(false);
    }
  }, [agent.id, agent.name, onDeleted, onClose]);

  // Details/Runtime/Personality all edit one form and persist through the same
  // save — one shared patch handler + footer keeps the three tabs identical.
  const patchForm = useCallback((patch: Partial<CloudAgentFormState>) => setForm((f) => ({ ...f, ...patch })), []);
  const saveFooter = (
    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 18 }}>
      <button type="button" onClick={saveDetails} disabled={saving || !form.name.trim() || !!surfaceRefusal} style={btnPrimary}>
        {saving ? t('saving') : t('save')}
      </button>
    </div>
  );

  if (!open) return null;

  return (
    <>
      <div className="project-panel-overlay slide-panel-overlay" role="presentation" style={panelOverlayStyle} onClick={onClose} aria-hidden />
      <div className="project-panel-drawer slide-panel-drawer" style={{ ...panelDrawerBaseStyle, width: resolvePanelWidth(effectiveWidth) }} role="dialog" aria-label={t('ariaPanel')}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', flexShrink: 0, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 'var(--font-size-card-title)', color: 'var(--text-strong)' }}>{agent.name}</div>
            {agent.title && agent.title !== agent.name && (
              <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--muted)', marginTop: 2 }}>{agent.title}</div>
            )}
            {/* Assigned workspace role(s) — surfaces the roster pin right in the header. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              <span style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--muted)' }}>{t('roleLabel')}</span>
              {assignedRoles.length === 0 ? (
                <span style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--muted)', fontStyle: 'italic' }}>{t('roleNone')}</span>
              ) : (
                assignedRoles.map((r) => (
                  <span key={r.assignmentId} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--font-size-eyebrow)', fontWeight: 600, padding: '2px 8px', borderRadius: 'var(--radius-full)', background: 'var(--surface-coral-soft)', color: 'var(--coral-bright)' }}>
                    {r.icon && <span aria-hidden><Icon source={r.icon} size={14} /></span>}{r.name}
                  </span>
                ))
              )}
            </div>
          </div>
          {/* The header's trailing group: badges, actions, then the panel's
              way out. Its own wrapping row so a narrow drawer stacks the
              actions while the close button stays in the top-right corner. */}
          <div className="panel-header-trail">
            {agent.published
              ? <span className="badge-green">{t('statusPublished')}</span>
              : <span style={{ fontSize: 'var(--font-size-eyebrow)', padding: '2px 8px', borderRadius: 'var(--radius-full)', background: 'var(--bg-elevated)', color: 'var(--muted)' }}>{t('statusDraft')}</span>}
            {showWidthControl && (
              <PanelWidthControl value={effectiveWidth as PanelWidth} onChange={chooseWidth} />
            )}
            {canDeleteAgent(agent) && (
              <button type="button" onClick={remove} disabled={saving} style={{ ...btnSubtle, color: 'var(--error-text)' }}>{tc('delete')}</button>
            )}
            {/* Top right, last in the row — the app-wide panel close corner. */}
            <PanelCloseButton onClose={onClose} />
          </div>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 2, padding: '0 20px', borderBottom: '1px solid var(--border-subtle)', overflowX: 'auto', flexShrink: 0 }}>
          {TABS.map(({ id, label }) => (
            <button key={id} type="button" onClick={() => setActiveTab(id)} style={{ padding: '12px 14px', fontSize: 'var(--font-size-small)', fontWeight: 600, color: activeTab === id ? 'var(--coral-bright)' : 'var(--text-secondary)', background: 'none', border: 'none', borderBottom: activeTab === id ? '2px solid var(--coral-bright)' : '2px solid transparent', cursor: 'pointer', whiteSpace: 'nowrap', marginBottom: -1 }}>
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>
          {error && <div style={{ marginBottom: 12, fontSize: 'var(--font-size-small)', color: 'var(--error-text)' }}>{error}</div>}

          {activeTab === 'details' && (
            <>
              <CloudAgentDetailsFields form={form} onChange={patchForm} />
              {saveFooter}
            </>
          )}

          {activeTab === 'runtime' && (
            <>
              <CloudAgentRuntimeFields form={form} onChange={patchForm} />
              {saveFooter}
            </>
          )}

          {activeTab === 'personality' && (
            <>
              {/* At-a-glance readout (self-hides when none is set) above the editor. */}
              <div style={{ marginBottom: 16 }}>
                <PersonalitySummary profile={form.psychometric} />
              </div>
              <CloudAgentPersonalityFields form={form} onChange={patchForm} />
              {saveFooter}
              {/* Personality LEARNING + TRACKING (Gaps 6 & 7): which personality this
                  agent applied to recent runs, and outcome-driven reinforcement
                  suggestions the owner can Apply/Dismiss. */}
              <div style={{ marginTop: 20, paddingTop: 18, borderTop: '1px solid var(--border-subtle)' }}>
                <PersonalityUsagePanel agentId={agent.id} canApply={owner} onApplied={onSaved} />
              </div>
            </>
          )}

          {activeTab === 'capabilities' && (
            bridgeError ? (
              <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--error-text)', padding: 16 }}>{bridgeError}</div>
            ) : bridgeId == null ? (
              <div style={{ color: 'var(--muted)', fontSize: 'var(--font-size-small)', padding: 16 }}>{t('loadingCapabilities')}</div>
            ) : (
              <>
                <p style={{ fontSize: 'var(--font-size-small)', color: 'var(--muted)', marginTop: 0, marginBottom: 14 }}>
                  {t('capabilitiesHint')}
                </p>
                <CapabilitiesContent
                  scope="agent"
                  scopeId={bridgeId}
                  tenantId={tenantId != null ? String(tenantId) : undefined}
                  hideSections={['governance']}
                />
              </>
            )
          )}

          {activeTab === 'pricing' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p style={{ fontSize: 'var(--font-size-small)', color: 'var(--muted)', margin: 0 }}>
                {t.rich('pricingIntro', { name: agent.name, strong: (chunks) => <strong>{chunks}</strong> })}
              </p>
              <div>
                <label style={labelStyle}>{t('pricingModel')}</label>
                <Select style={inputStyle} value={pricingModel} onChange={(e) => setPricingModel(e.target.value as AgentPricingModel)}>
                  <option value="flat_fee">{t('pricingFlatFee')}</option>
                  <option value="consumption">{t('pricingConsumption')}</option>
                </Select>
              </div>
              <div>
                <label style={labelStyle}>{t('priceUsd')}</label>
                <input style={inputStyle} type="number" min="0" step="0.01" value={priceDollars} onChange={(e) => setPriceDollars(e.target.value)} />
              </div>
              {pricingModel === 'consumption' && (
                <div>
                  <label style={labelStyle}>{t('perUnit')}</label>
                  <input style={inputStyle} value={priceUnit} onChange={(e) => setPriceUnit(e.target.value)} placeholder={t('perUnitPlaceholder')} />
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                {agent.published && (
                  <button type="button" onClick={() => savePricing(false)} disabled={saving} style={btnSubtle}>{t('unpublish')}</button>
                )}
                <button type="button" onClick={() => savePricing(true)} disabled={saving} style={btnPrimary}>
                  {saving ? t('saving') : agent.published ? t('savePrice') : t('publish')}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'performance' && owner && (
            perfError ? (
              <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--error-text)', padding: 16 }}>{perfError}</div>
            ) : perf == null ? (
              <div style={{ color: 'var(--muted)', fontSize: 'var(--font-size-small)', padding: 16 }}>{t('loadingPerformance')}</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <p style={{ fontSize: 'var(--font-size-small)', color: 'var(--muted)', margin: 0 }}>
                  {t.rich('performanceIntro', { name: agent.name, count: perf.hiredTenants, strong: (chunks) => <strong>{chunks}</strong> })}
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
                  <PerfStat label={t('perfSuccessRate')} value={perf.successRate == null ? '—' : `${Math.round(perf.successRate * 100)}%`} />
                  <PerfStat label={t('perfRuns')} value={`${perf.totalRuns}`} sub={t('perfRunsSub', { ok: perf.completedRuns, failed: perf.failedRuns })} />
                  <PerfStat label={t('perfAvgLatency')} value={perf.avgLatencyMs == null ? '—' : formatLatency(perf.avgLatencyMs)} />
                  <PerfStat label={t('perfAvgRating')} value={perf.avgRating == null ? '—' : `${perf.avgRating.toFixed(1)}★`} sub={t('perfRatingSub', { count: perf.ratingCount })} />
                </div>

                <div>
                  <div style={{ fontSize: 'var(--font-size-small)', fontWeight: 600, color: 'var(--text-strong)', marginBottom: 8 }}>{t('buyerFeedback')}</div>
                  {perf.feedback.length === 0 ? (
                    <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--muted)' }}>{t('noFeedback')}</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {perf.feedback.map((f, i) => (
                        <div key={i} className="text-gray-100" style={{ padding: '10px 12px', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', background: 'var(--bg-elevated)' }}>
                          <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--coral-bright)', fontWeight: 600 }}>{'★'.repeat(f.rating)}{'☆'.repeat(5 - f.rating)}</div>
                          {f.comment && <div style={{ fontSize: 'var(--font-size-small)', marginTop: 4 }}>{f.comment}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </>
  );
}
