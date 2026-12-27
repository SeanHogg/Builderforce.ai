import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useConfirm } from '@/components/ConfirmProvider';
import { SlideOutPanel } from '@/components/SlideOutPanel';
import { ClickableCard } from '@/components/ClickableCard';
import { ConnectToggleButton } from '@/components/integrations/ConnectToggleButton';
import { ConsumptionMeterCard } from '@/components/UsageMeter';
import { ConnectionRoleNotice } from '@/components/llm/ConnectionRoleNotice';
import { PrecedencePanel } from '@/components/llm/PrecedencePanel';
import { cardStyle, sectionTitle } from '@/components/llm/providerKeysStyles';
import { openRouterConnectionsApi, providerKeysApi, type ByoPrecedenceEntry, type ConnectionAuthAlert, type OpenRouterConnection, type ProviderAuthAlert, type ProviderAuthType } from '@/lib/builderforceApi';
import { faultMessage } from '@/lib/apiClient';
import { useErrorMessage } from '@/i18n/useErrorMessage';
import { REPLAY_BLOCK } from '@/lib/replaySensitive';
import { llmProviderInfo, type LlmProvider } from '@builderforce/model-catalog';
import { useManagerGate } from '@/lib/useDeveloperGate';
import { type ProviderConfig, PROVIDERS, LOCAL_RUNTIMES, wrapStyle, providerLabel, precedenceEntryLabel, precedenceLeaderLabel, AuthAlertNotice, ProviderStatusChip, useProviderDisconnect } from '@/components/llm/providerConnectionDetails';
import { ProviderConnectionCard } from '@/components/llm/ProviderConnectionCard';
import { LocalRuntimeConnectionCard } from '@/components/llm/LocalRuntimeConnectionCard';
import { OpenRouterConnectionsPanel } from '@/components/llm/OpenRouterConnectionsPanel';

/**
 * BYO (bring-your-own-provider) credentials. A workspace manager connects their OWN
 * frontier-model accounts — Anthropic, OpenAI, and/or Google — and the platform
 * routes calls through the tenant's account instead of Builderforce's metered pool.
 * Connecting a provider unlocks that provider's models in every picker and (for a
 * free plan) unlocks model choice; own-machine (on-prem/VSIX) usage is then free,
 * cloud-agent usage is still charged.
 *
 * ONE shared {@link ProviderConnectionCard} renders each provider — the provider
 * config drives the differences (Anthropic also offers a Pro/Max SUBSCRIPTION via
 * OAuth; OpenAI/Google are API-key only). Secrets are write-only: we only show
 * whether/how a credential is configured, never the value. Fully localized under
 * the `providerKeys` namespace; brand names + key formats stay literal.
 */
export function ProviderKeysSettings({
  search = '', viewMode = 'card', priorityOpen = false, onPriorityClose, onLeaderChange,
}: {
  search?: string;
  viewMode?: 'card' | 'table';
  priorityOpen?: boolean;
  onPriorityClose?: () => void;
  /** Display label of the account currently LEADING the BYO precedence list (null when
   *  nothing is ranked). The label — not a provider id — because the leader may be an
   *  OpenRouter connection, which has no provider id; see {@link precedenceEntryLabel}. */
  onLeaderChange?: (leaderLabel: string | null) => void;
}) {
  const errorMessage = useErrorMessage();
  const t = useTranslations('providerKeys');
  const confirm = useConfirm();
  const disconnectProvider = useProviderDisconnect(t);
  // Disconnecting from a card is a write; opening the drawer to look is not, so Connect stays live.
  const gate = useManagerGate('integrations.manage');
  const disconnectGate = (connected: boolean) => (connected ? { disabled: !gate.allowed, title: gate.title } : {});
  const [authByProvider, setAuthByProvider] = useState<Partial<Record<LlmProvider, ProviderAuthType>>>({});
  // BYO precedence — connected providers, most-preferred first. Seeded from the backend
  // order (priority asc, unset last), then kept in sync as providers connect/disconnect.
  const [order, setOrder] = useState<string[]>([]);
  const [precedenceEntries, setPrecedenceEntries] = useState<ByoPrecedenceEntry[]>([]);
  const [openRouterConnections, setOpenRouterConnections] = useState<OpenRouterConnection[]>([]);
  // Server-reported so the usage copy states the period the numbers actually cover; the
  // 30-day default only applies before the first read lands.
  const [usageWindowDays, setUsageWindowDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeProvider, setActiveProvider] = useState<LlmProvider | null>(null);
  const [openRouterOpen, setOpenRouterOpen] = useState(false);
  const [openLocalRuntime, setOpenLocalRuntime] = useState<LlmProvider | null>(null);
  const [usageByProvider, setUsageByProvider] = useState<Partial<Record<LlmProvider, { tokens: number }>>>({});
  const matchesSearch = (p: ProviderConfig) => !search.trim() || `${p.label} ${p.id}`.toLowerCase().includes(search.trim().toLowerCase());
  const visibleProviders = PROVIDERS.filter(matchesSearch);
  // Self-hosted runtimes keep their own form (base URL + model), but their names and
  // search match come from the same shared provider data as every other card.
  const localRuntimes = LOCAL_RUNTIMES.map((p) => ({ ...p, label: providerLabel(p, t) }));
  const visibleLocalRuntimes = localRuntimes.filter(matchesSearch);
  const activeLocalRuntime = localRuntimes.find((p) => p.id === openLocalRuntime) ?? null;

  // Rejected-account notices keyed by provider, from the LIST read — so an operator
  // sees "this account isn't being used" on the grid without having to open each
  // provider's drawer. Cleared implicitly on every refresh (a provider absent from
  // the new map has no live alert).
  const [alertByProvider, setAlertByProvider] = useState<Partial<Record<LlmProvider, ProviderAuthAlert>>>({});

  const refresh = () => {
    return providerKeysApi.list()
      .then(async (r) => {
        // The OpenRouter reads are enrichments. Keep the established provider
        // cards usable during a rolling deploy or a transient failure on either
        // new endpoint.
        const fallbackEntries: ByoPrecedenceEntry[] = r.details.map((detail) => ({
          ref: detail.provider,
          kind: 'provider',
          provider: detail.provider,
          priority: detail.priority,
        }));
        const [connectionResult, precedenceResult] = await Promise.all([
          openRouterConnectionsApi.list().catch(() => ({ connections: [], usageWindowDays: undefined })),
          openRouterConnectionsApi.precedence().catch(() => ({ entries: fallbackEntries })),
        ]);
        const map: Partial<Record<LlmProvider, ProviderAuthType>> = {};
        const alerts: Partial<Record<LlmProvider, ProviderAuthAlert>> = {};
        for (const d of r.details) {
          map[d.provider] = d.authType;
          if (d.authAlert) alerts[d.provider] = d.authAlert;
        }
        setUsageByProvider(Object.fromEntries(
          r.details.map((d) => [d.provider, { tokens: d.usage?.tokens ?? 0 }]),
        ));
        if (r.usageWindowDays) setUsageWindowDays(r.usageWindowDays);
        setAuthByProvider(map);
        setAlertByProvider(alerts);
        setOpenRouterConnections(connectionResult.connections);
        if (connectionResult.usageWindowDays) setUsageWindowDays(connectionResult.usageWindowDays);
        setPrecedenceEntries(precedenceResult.entries);
        const refs = precedenceResult.entries.map((entry) => entry.ref);
        setOrder(refs);
        onLeaderChange?.(precedenceLeaderLabel(precedenceResult.entries, refs, t));
      })
      .catch((e: Error) => setError(errorMessage(e)))
      .finally(() => setLoading(false));
  };

  useEffect(() => { void refresh(); }, []);

  // Reflect a connect/disconnect in the precedence list: append a newly-connected
  // provider to the tail (lowest precedence until reordered), drop a removed one.
  const syncOrder = (provider: LlmProvider, authType: ProviderAuthType | null) =>
    setOrder((prev) =>
      authType === null ? prev.filter((p) => p !== provider)
      : prev.includes(provider) ? prev
      : [...prev, provider],
    );

  const persistOrder = async (next: string[]) => {
    setOrder(next); // optimistic
    onLeaderChange?.(precedenceLeaderLabel(precedenceEntries, next, t));
    try {
      await providerKeysApi.setPriority(next);
    } catch (e) {
      setError(faultMessage(e, t('precedence.errSave')));
    }
  };

  /** Apply a fresh probe verdict to ONE registration. The connections array stays the single
   *  source for both the drawer rows and the grid card, so they cannot disagree about which
   *  registrations need attention. */
  const applyConnectionAlert = (connectionId: number, alert: ConnectionAuthAlert | null) =>
    setOpenRouterConnections((prev) => prev.map((connection) => {
      if (connection.id !== connectionId) return connection;
      if (alert) return { ...connection, authAlert: alert };
      const { authAlert: _cleared, ...healthy } = connection;
      return healthy;
    }));

  /**
   * Reflect a connect/disconnect for ONE provider across everything this page derives from
   * it: the auth map, its (now stale) alert, and its place in the precedence list. Shared by
   * the drawer and the card's Disconnect button — a second copy is how the grid ends up
   * still warning about an account that was just removed.
   */
  const applyAuthChange = (provider: LlmProvider, authType: ProviderAuthType | null) => {
    setAuthByProvider((prev) => { const next = { ...prev }; if (authType === null) delete next[provider]; else next[provider] = authType; return next; });
    // A reconnect/removal clears the server-side alert, so drop the local one too rather
    // than leaving the card warning about work just done.
    setAlertByProvider((prev) => { const next = { ...prev }; delete next[provider]; return next; });
    syncOrder(provider, authType);
    const nextOrder = authType === null ? order.filter((id) => id !== provider)
      : order.includes(provider) ? order
      : [...order, provider];
    onLeaderChange?.(precedenceLeaderLabel(precedenceEntries, nextOrder, t));
  };

  /** Disconnect OpenRouter as a whole — the card states ONE connected/not-connected fact for
   *  the registration set, so its Disconnect must clear the set. Per-registration removal
   *  stays in the drawer, where each one is named. */
  const disconnectOpenRouter = async () => {
    if (!(await confirm({ message: t('openRouter.confirmDisconnectAll', { count: openRouterConnections.length }), destructive: true }))) return;
    await Promise.all(openRouterConnections.map((connection) => openRouterConnectionsApi.remove(connection.id)));
    await refresh();
  };

  const brokenConnections = openRouterConnections.filter((connection) => connection.authAlert).length;

  const precedenceLabels: Record<string, string> = Object.fromEntries(
    precedenceEntries.map((entry) => [entry.ref, precedenceEntryLabel(entry, t)]),
  );

  return (
    <div {...REPLAY_BLOCK}>
      <div style={{ ...sectionTitle, fontSize: 'var(--font-size-card-title)', marginBottom: 4 }}>{t('title')}</div>
      <p style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)', margin: '0 0 14px' }}>{t('subtitle')}</p>
      <ConnectionRoleNotice />

      {error && <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--coral-bright)', marginBottom: 10 }}>{t('errorPrefix', { message: error })}</div>}

      {loading ? (
        <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)' }}>{t('loading')}</div>
      ) : (
        <>
          <div style={viewMode === 'card' ? wrapStyle : { display: 'flex', flexDirection: 'column', gap: 10 }}>
            {(!search.trim() || 'openrouter models routing'.includes(search.trim().toLowerCase())) && (
              <ClickableCard ariaLabel="OpenRouter" onClick={() => setOpenRouterOpen(true)} style={{ ...cardStyle, cursor: 'pointer', textAlign: 'left', display: 'flex', flexDirection: viewMode === 'table' ? 'row' : 'column', alignItems: viewMode === 'table' ? 'center' : 'stretch', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={sectionTitle}>OpenRouter</div>
                  <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)' }}>{t('openRouter.cardBlurb')}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  {/* Registered ≠ working: a registration whose key was revoked or ran out of
                      credit still stores and still lists, so a count alone would paint this
                      green forever. A live alert downgrades it exactly as it does a provider. */}
                  <span style={{
                    flex: 1, minWidth: 0,
                    fontSize: 'var(--font-size-small)', fontWeight: 650, whiteSpace: 'normal',
                    color: brokenConnections ? 'var(--warning-text)'
                      : openRouterConnections.length ? 'var(--success-text)'
                      : 'var(--text-muted)',
                  }}>
                    {brokenConnections
                      ? t('status.needsAttention', { label: t('openRouter.brokenCount', { count: brokenConnections }) })
                      : openRouterConnections.length
                        ? t('openRouter.connectedCount', { count: openRouterConnections.length })
                        : t('status.notConnected')}
                  </span>
                  <ConnectToggleButton
                    connected={openRouterConnections.length > 0}
                    {...disconnectGate(openRouterConnections.length > 0)}
                    name="OpenRouter"
                    onConnect={() => setOpenRouterOpen(true)}
                    onDisconnect={disconnectOpenRouter}
                  />
                </div>
              </ClickableCard>
            )}
            {visibleLocalRuntimes.map((runtime) => (
              <ClickableCard key={runtime.id} ariaLabel={runtime.label} onClick={() => setOpenLocalRuntime(runtime.id)} style={{ ...cardStyle, cursor: 'pointer', textAlign: 'left', display: 'flex', flexDirection: viewMode === 'table' ? 'row' : 'column', alignItems: viewMode === 'table' ? 'center' : 'stretch', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={sectionTitle}>{runtime.label}</div>
                  <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)' }}>{t('localRuntime.cardBlurb', { brand: llmProviderInfo(runtime.id).label })}</div>
                  {alertByProvider[runtime.id] && <AuthAlertNotice alert={alertByProvider[runtime.id]!} t={t} />}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <ProviderStatusChip
                    label={runtime.label}
                    subscription={runtime.label}
                    authType={authByProvider[runtime.id] ?? null}
                    {...(alertByProvider[runtime.id] ? { alert: alertByProvider[runtime.id]! } : {})}
                    t={t}
                    style={{ flex: 1, minWidth: 0, whiteSpace: 'normal' }}
                  />
                  <ConnectToggleButton
                    connected={authByProvider[runtime.id] != null}
                    {...disconnectGate(authByProvider[runtime.id] != null)}
                    name={runtime.label}
                    onConnect={() => setOpenLocalRuntime(runtime.id)}
                    onDisconnect={async () => {
                      if (await disconnectProvider(
                        runtime,
                        authByProvider[runtime.id] ?? null,
                      )) applyAuthChange(runtime.id, null);
                    }}
                  />
                </div>
              </ClickableCard>
            ))}
            {visibleProviders.map((p) => (
              <ClickableCard key={p.id} ariaLabel={p.label} onClick={() => setActiveProvider(p.id)} style={{ ...cardStyle, cursor: 'pointer', textAlign: 'left', display: 'flex', flexDirection: viewMode === 'table' ? 'row' : 'column', alignItems: viewMode === 'table' ? 'center' : 'stretch', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flex: 1, minWidth: 0 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={sectionTitle}>{p.label}</div>
                    <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)' }}>{t(`provider.${p.id}.blurb`)}</div>
                    {/* Surfaced on the grid, not only in the drawer: an account that is
                        connected-but-rejected looks identical to a healthy one here, and
                        an operator who never opens the drawer would never find out. */}
                    {alertByProvider[p.id] && <AuthAlertNotice alert={alertByProvider[p.id]!} t={t} />}
                  </div>
                  {usageByProvider[p.id] && (
                    <ConsumptionMeterCard
                      meter={{
                        key: 'provider_tokens', unit: 'tokens',
                        used: usageByProvider[p.id]?.tokens ?? 0,
                        limit: -1, unlimited: true, remaining: -1, percentUsed: 0,
                      }}
                      isFree={false}
                      title={t('diagnostic.builderforceTokens')}
                      usageOnly
                      periodLabel={t('diagnostic.periodLabel', { period: `${usageWindowDays} days` })}
                    />
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <ProviderStatusChip
                    label={p.label}
                    subscription={p.subscription !== null ? t(`provider.${p.id}.subscription`) : p.label}
                    authType={authByProvider[p.id] ?? null}
                    {...(alertByProvider[p.id] ? { alert: alertByProvider[p.id]! } : {})}
                    t={t}
                    style={{ flex: 1, minWidth: 0, whiteSpace: 'normal' }}
                  />
                  <ConnectToggleButton
                    connected={authByProvider[p.id] != null}
                    {...disconnectGate(authByProvider[p.id] != null)}
                    name={p.label}
                    onConnect={() => setActiveProvider(p.id)}
                    onDisconnect={async () => {
                      if (await disconnectProvider(p, authByProvider[p.id] ?? null)) applyAuthChange(p.id, null);
                    }}
                  />
                </div>
              </ClickableCard>
            ))}
          </div>

          {activeProvider && (() => {
            const p = PROVIDERS.find((item) => item.id === activeProvider)!;
            return (
              <SlideOutPanel open onClose={() => setActiveProvider(null)} title={p.label} widthStorageKey="provider-connection">
                <div style={{ padding: 20 }}>
                  <ProviderConnectionCard
                    config={p}
                    authType={authByProvider[p.id] ?? null}
                    t={t}
                    onHealthChange={(alert) => setAlertByProvider((prev) => {
                      const next = { ...prev };
                      if (alert) next[p.id] = alert; else delete next[p.id];
                      return next;
                    })}
                    onChange={(authType) => applyAuthChange(p.id, authType)}
                  />
                </div>
              </SlideOutPanel>
            );
          })()}

          <SlideOutPanel open={openRouterOpen} onClose={() => setOpenRouterOpen(false)} title="OpenRouter" widthStorageKey="provider-openrouter">
            <div style={{ padding: 20 }}>
              <OpenRouterConnectionsPanel
                connections={openRouterConnections}
                usageWindowDays={usageWindowDays}
                t={t}
                onChanged={refresh}
                onHealthChange={applyConnectionAlert}
              />
            </div>
          </SlideOutPanel>

          {activeLocalRuntime && (
            <SlideOutPanel open onClose={() => setOpenLocalRuntime(null)} title={activeLocalRuntime.label} widthStorageKey="provider-local-runtime">
              <div style={{ padding: 20 }}>
                <LocalRuntimeConnectionCard
                  key={activeLocalRuntime.id}
                  config={activeLocalRuntime}
                  configured={authByProvider[activeLocalRuntime.id] != null}
                  t={t}
                  onHealthChange={(alert) => setAlertByProvider((prev) => {
                    const next = { ...prev };
                    if (alert) next[activeLocalRuntime.id] = alert; else delete next[activeLocalRuntime.id];
                    return next;
                  })}
                  onChange={(authType) => applyAuthChange(activeLocalRuntime.id, authType)}
                />
              </div>
            </SlideOutPanel>
          )}

          <SlideOutPanel open={priorityOpen} onClose={() => onPriorityClose?.()} title={t('precedence.title')} widthStorageKey="provider-precedence">
            <div style={{ padding: 20 }}>
              <PrecedencePanel order={order} labels={precedenceLabels} onReorder={persistOrder} />
            </div>
          </SlideOutPanel>
        </>
      )}
    </div>
  );
}
