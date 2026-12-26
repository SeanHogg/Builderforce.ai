import { useCallback, useEffect, useState } from 'react';
import { ConnectionRoleNotice } from '@/components/llm/ConnectionRoleNotice';
import { ConnectionTestNote } from '@/components/llm/ConnectionTestButton';
import { ProviderModelPicker } from '@/components/llm/ProviderModelPicker';
import { buttonDanger, buttonPrimary, cardStyle, inputStyle, sectionTitle } from '@/components/llm/providerKeysStyles';
import { ProbeResultLine, ProviderHealthHeader, useProbeRunner, type ProbeVerdict } from '@/components/llm/ProviderProbeVerdict';
import { providerKeysApi, type ProviderAuthAlert, type ProviderAuthType, type ProviderDiagnostic } from '@/lib/builderforceApi';
import { faultMessage } from '@/lib/apiClient';
import { useErrorMessage } from '@/i18n/useErrorMessage';
import { useProviderReconnect, type ReconnectFailure } from '@seanhogg/builderforce-brain-ui';
import { webConnections } from '@/lib/providerConnections';
import { useManagerGate } from '@/lib/useDeveloperGate';
import { type ProviderConfig, dividerRow, dividerLine, type TFn, providerLabel, UsageStrip, AuthAlertNotice, ProviderStatusChip, useProviderDisconnect } from '@/components/llm/providerConnectionDetails';

/**
 * One provider's connect card. Owns its own draft/busy/connect state and decides
 * its own UI from the provider config (OAuth block only when supported). Reports
 * the resolved auth type up so the parent's status stays in one place.
 */
export function ProviderConnectionCard({
  config,
  authType,
  onChange,
  onHealthChange,
  t,
}: {
  config: ProviderConfig;
  authType: ProviderAuthType | null; // null = nothing configured
  onChange: (authType: ProviderAuthType | null) => void;
  /** Report a fresh health verdict (from a probe) up so the grid repaints too. */
  onHealthChange: (alert: ProviderAuthAlert | null) => void;
  t: TFn;
}) {
  const errorMessage = useErrorMessage();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The subscription connect — THE shared state machine (start → paste | device approval)
   *  the composer's Connected accounts section runs too. A device wait ends with the card. */
  const reconnect = useProviderReconnect(webConnections.client, config.id, {
    openUrl: webConnections.openUrl,
    onConnected: () => onChange('oauth'),
  });
  const connecting = reconnect.phase !== 'idle' && reconnect.phase !== 'starting';
  const connectBusy = reconnect.phase === 'starting' || reconnect.phase === 'finishing';
  /** A connect in flight owns the card: removing or replacing the credential under it would
   *  let the late approval store the account straight back. */
  const connectInFlight = reconnect.phase !== 'idle';
  const gate = useManagerGate('integrations.manage');
  /** No write may start: one is running, or this person's role does not allow them. */
  const locked = busy || !gate.allowed;
  const [diagnostic, setDiagnostic] = useState<ProviderDiagnostic | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ProbeVerdict | null>(null);
  const disconnect = useProviderDisconnect(t);
  const runProbe = useProbeRunner(t);

  const loadDiagnostic = useCallback(
    () => providerKeysApi.status(config.id).then(setDiagnostic).catch((e: Error) => setError(errorMessage(e))),
    [config.id, errorMessage],
  );
  // `authType` is a re-read trigger: a connect or disconnect changes what status reports.
  useEffect(() => { void loadDiagnostic(); }, [loadDiagnostic, authType]);

  const testConnection = async () => {
    setTesting(true); setTestResult(null); setError(null);
    try {
      const { verdict, result } = await runProbe(config.label, () => providerKeysApi.test(config.id));
      setTestResult(verdict);
      if (!result) return;
      // Repaint the whole page's health from THIS verdict — the probe just wrote (or
      // cleared) the alert server-side, so the grid behind the drawer would otherwise keep
      // showing the stale colour until its next full refresh.
      onHealthChange(result.authAlert ?? null);
      await loadDiagnostic();
    } finally { setTesting(false); }
  };

  const configured = authType !== null;
  const blurb = t(`provider.${config.id}.blurb`);
  const subscription = config.subscription !== null ? t(`provider.${config.id}.subscription`) : '';

  const saveKey = async () => {
    const apiKey = draft.trim();
    if (!apiKey) return;
    setBusy(true); setError(null);
    try {
      await providerKeysApi.set(config.id, apiKey);
      onChange('api_key');
      setDraft('');
    } catch (e) {
      setError(faultMessage(e, t('errSaveKey')));
    } finally {
      setBusy(false);
    }
  };

  /** Why a connect ended without a connection, in the operator's language. A dead code
   *  sends the card back to Connect (the hook already reset it), so it says to start over. */
  const connectFailureText = (failure: ReconnectFailure): string => {
    switch (failure.reason) {
      case 'expired': return config.subscription === 'device' ? t('errDeviceExpired') : t('errCodeExpired');
      case 'denied': return t('errConnectDeclined');
      case 'unavailable': return t('errStartConnect');
      default: return failure.detail ?? t('errConnectSubscription');
    }
  };
  const shownError = error ?? (reconnect.failure ? connectFailureText(reconnect.failure) : null);

  const remove = async () => {
    setBusy(true); setError(null);
    try {
      if (await disconnect(config, authType)) onChange(null);
    } catch (e) {
      setError(faultMessage(e, t('errRemove')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={cardStyle}>
      <div style={sectionTitle}>{config.label}</div>
      <p style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)', margin: '0 0 12px' }}>{blurb}</p>
      <ConnectionRoleNotice />

      <div style={{ padding: 12, marginBottom: 14, borderRadius: 'var(--radius-md)', background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}>
        <ProviderHealthHeader diagnostic={diagnostic} configured={configured} testing={testing} onTest={testConnection} t={t} />
        <UsageStrip
          t={t}
          days={diagnostic?.usage.periodDays ?? 30}
          requests={diagnostic?.usage.requests ?? 0}
          tokens={diagnostic?.usage.tokens ?? 0}
          lastUsedAt={diagnostic?.usage.lastUsedAt ?? null}
        />
        <ConnectionTestNote t={t} />
        {testResult && <ProbeResultLine result={testResult} t={t} />}
        {/* Dispatch-observed rejection — the reason this "connected" account is not
            actually serving anything. Sits under the status strip because that is
            where an operator already looks to answer "is this working?". */}
        {diagnostic?.authAlert && <AuthAlertNotice alert={diagnostic.authAlert} t={t} />}
      </div>

      {shownError && <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--coral-bright)', marginBottom: 10 }}>{t('errorPrefix', { message: shownError })}</div>}

      <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <ProviderStatusChip
          label={config.label}
          subscription={subscription || config.label}
          authType={authType}
          {...(diagnostic?.authAlert ? { alert: diagnostic.authAlert } : {})}
          t={t}
        />
        {configured && (
          <button type="button" onClick={remove} disabled={locked || connectInFlight} title={gate.title} style={{ ...buttonDanger, padding: '2px 10px', opacity: locked || connectInFlight ? 0.5 : 1 }}>
            {authType === 'oauth' ? t('disconnect') : t('remove')}
          </button>
        )}
      </div>

      {/* ── Subscription connect (OAuth) — Anthropic only ─────────────────── */}
      {config.subscription !== null && (
        <>
          {!connecting ? (
            <button
              type="button"
              onClick={() => { setError(null); void reconnect.start(); }}
              disabled={locked || connectBusy}
              title={gate.title}
              style={{ ...buttonPrimary, opacity: locked || connectBusy ? 0.5 : 1 }}
            >
              {busy || connectBusy ? t('working') : authType === 'oauth' ? t('reconnect', { subscription }) : t('connect', { subscription })}
            </button>
          ) : reconnect.phase === 'device' ? (
            /* Device grant: the code already travelled in the URL, so there is nothing to
               paste. Show it so the operator can check the page they landed on shows the
               same one, and wait — the poll finishes the connect on its own. */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)', margin: 0 }}>
                {t('deviceApprovePrompt', { subscription })}
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <code
                  style={{
                    fontSize: 'var(--font-size-body)', letterSpacing: '0.12em', padding: '6px 10px',
                    background: 'var(--bg-muted)', border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)', color: 'var(--text-primary)',
                  }}
                >
                  {reconnect.userCode ?? '…'}
                </code>
                <span style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)' }} role="status">
                  {t('deviceWaiting')}
                </span>
                <button type="button" onClick={reconnect.cancel} disabled={busy} style={{ ...buttonDanger, flexShrink: 0 }}>
                  {t('cancel')}
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)', margin: 0 }}>
                {t.rich(`provider.${config.id}.pastePrompt`, { code: (chunks) => <code>{chunks}</code> })}
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="text"
                  value={reconnect.code}
                  onChange={(e) => reconnect.setCode(e.target.value)}
                  placeholder={t(`provider.${config.id}.pastePlaceholder`)}
                  disabled={busy || connectBusy}
                  style={{ ...inputStyle, flex: '1 1 180px' }}
                />
                <button type="button" onClick={() => { setError(null); void reconnect.finish(); }} disabled={locked || connectBusy || !reconnect.code.trim()} title={gate.title} style={{ ...buttonPrimary, opacity: locked || connectBusy || !reconnect.code.trim() ? 0.5 : 1, flexShrink: 0 }}>
                  {connectBusy ? t('connecting') : t('finish')}
                </button>
                <button type="button" onClick={reconnect.cancel} disabled={busy || connectBusy} style={{ ...buttonDanger, flexShrink: 0 }}>
                  {t('cancel')}
                </button>
              </div>
            </div>
          )}
          <p style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)', margin: '8px 0 0' }}>
            {t.rich('ownAccountNote', { b: (chunks) => <strong style={{ color: 'var(--text-primary)' }}>{chunks}</strong> })}
          </p>
          <div style={dividerRow}><div style={dividerLine} /> {t('orUseApiKey')} <div style={dividerLine} /></div>
        </>
      )}

      {/* ── API key ────────────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input
          type="password"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={authType === 'api_key' ? t('keyPlaceholderReplace', { placeholder: config.keyPlaceholder }) : config.keyPlaceholder}
          disabled={locked}
          style={{ ...inputStyle, flex: '1 1 180px' }}
        />
        <button type="button" onClick={saveKey} disabled={locked || connectInFlight || !draft.trim()} title={gate.title} style={{ ...buttonPrimary, opacity: locked || connectInFlight || !draft.trim() ? 0.5 : 1, flexShrink: 0 }}>
          {busy ? t('saving') : authType === 'api_key' ? t('replace') : t('save')}
        </button>
      </div>

      {/* Which of this account's models routing uses, in order — renders only for a
          connected provider that publishes a model catalog (Qwen Cloud today). */}
      <ProviderModelPicker provider={config.id} providerLabel={config.label} authType={authType} />
    </div>
  );
}
