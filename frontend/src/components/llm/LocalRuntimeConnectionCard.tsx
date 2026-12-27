import { useCallback, useEffect, useState } from 'react';
import { ConnectionRoleNotice } from '@/components/llm/ConnectionRoleNotice';
import { ConnectionTestNote } from '@/components/llm/ConnectionTestButton';
import { buttonDanger, buttonPrimary, cardStyle, inputStyle, sectionTitle } from '@/components/llm/providerKeysStyles';
import { ProbeResultLine, ProviderHealthHeader, useProbeRunner, type ProbeVerdict } from '@/components/llm/ProviderProbeVerdict';
import { providerKeysApi, type ProviderAuthAlert, type ProviderAuthType, type ProviderDiagnostic } from '@/lib/builderforceApi';
import { faultMessage } from '@/lib/apiClient';
import { useErrorMessage } from '@/i18n/useErrorMessage';
import { llmProviderInfo } from '@builderforce/model-catalog';
import { useManagerGate } from '@/lib/useDeveloperGate';
import { type ProviderConfig, type TFn, UsageStrip, AuthAlertNotice, ProviderStatusChip, useProviderDisconnect } from '@/components/llm/providerConnectionDetails';

/**
 * A self-hosted runtime's connect card — ONE form for every provider whose shared data
 * says `credential: 'local_runtime'` (self-hosted Ollama, FreeToken): base URL + the ONE
 * model this connection dispatches to + an optional key, rather than the single-apiKey
 * {@link ProviderConnectionCard}, because a self-hosted instance has no fixed catalog —
 * the tenant names both where it lives and which model to call, exactly like a
 * `direct/azure-openai/<deployment>` connection names one Azure deployment. Copy is
 * shared (`localRuntime.*`, parameterised by brand); the example address and model come
 * from the provider's `localRuntime` hints.
 *
 * Reuses the same status chip / Test button / diagnostic plumbing as every other
 * provider card — `providerKeysApi.status` and `.test` are generic over `LlmProvider`.
 */
export function LocalRuntimeConnectionCard({
  config,
  configured,
  onChange,
  onHealthChange,
  t,
}: {
  config: ProviderConfig;
  configured: boolean;
  onChange: (authType: ProviderAuthType | null) => void;
  onHealthChange: (alert: ProviderAuthAlert | null) => void;
  t: TFn;
}) {
  const errorMessage = useErrorMessage();
  // The bare brand for sentences ("your self-hosted Ollama instance"); `config.label`
  // already carries the "(self-hosted)" qualifier for titles.
  const brand = llmProviderInfo(config.id).label;
  const hints = config.localRuntime;
  const gate = useManagerGate('integrations.manage');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = busy || !gate.allowed;
  const [error, setError] = useState<string | null>(null);
  const [diagnostic, setDiagnostic] = useState<ProviderDiagnostic | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ProbeVerdict | null>(null);
  const disconnect = useProviderDisconnect(t);
  const runProbe = useProbeRunner(t);

  const loadDiagnostic = useCallback(
    () => providerKeysApi.status(config.id).then(setDiagnostic).catch((e: Error) => setError(errorMessage(e))),
    [config.id, errorMessage],
  );
  // `configured` is a re-read trigger: saving or removing the endpoint changes the status.
  useEffect(() => { void loadDiagnostic(); }, [loadDiagnostic, configured]);

  const testConnection = async () => {
    setTesting(true); setTestResult(null); setError(null);
    try {
      const { verdict, result } = await runProbe(config.label, () => providerKeysApi.test(config.id));
      setTestResult(verdict);
      if (!result) return;
      onHealthChange(result.authAlert ?? null);
      await loadDiagnostic();
    } finally { setTesting(false); }
  };

  const save = async () => {
    const url = baseUrl.trim();
    const modelId = model.trim();
    if (!url || !modelId) return;
    setBusy(true); setError(null);
    try {
      await providerKeysApi.setLocalRuntime(config.id, url, modelId, apiKey.trim() || undefined);
      onChange('api_key');
      setBaseUrl(''); setModel(''); setApiKey('');
    } catch (e) {
      setError(faultMessage(e, t('errSaveKey')));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true); setError(null);
    try {
      if (await disconnect(config, configured ? 'api_key' : null)) onChange(null);
    } catch (e) {
      setError(faultMessage(e, t('errRemove')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={cardStyle}>
      <div style={sectionTitle}>{config.label}</div>
      <p style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)', margin: '0 0 8px' }}>{t('localRuntime.blurb', { brand })}</p>
      <p style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)', margin: '0 0 12px' }}>{t('localRuntime.hostNote', { brand })}</p>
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
        {diagnostic?.authAlert && <AuthAlertNotice alert={diagnostic.authAlert} t={t} />}
      </div>

      {error && <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--coral-bright)', marginBottom: 10 }}>{t('errorPrefix', { message: error })}</div>}

      <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <ProviderStatusChip label={config.label} subscription={config.label} authType={configured ? 'api_key' : null} t={t} style={{ flex: 1, minWidth: 0 }} />
        {configured && (
          <button type="button" onClick={remove} disabled={locked} title={gate.title} style={{ ...buttonDanger, padding: '2px 10px', opacity: locked ? 0.5 : 1 }}>
            {t('remove')}
          </button>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <label style={{ display: 'block', fontSize: 'var(--font-size-small)', color: 'var(--text-muted)' }}>
          {t('localRuntime.baseUrlLabel')}
          <input
            type="text"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder={hints?.defaultBaseUrl ?? ''}
            disabled={locked}
            style={{ ...inputStyle, marginTop: 5 }}
          />
        </label>
        <label style={{ display: 'block', fontSize: 'var(--font-size-small)', color: 'var(--text-muted)' }}>
          {t('localRuntime.modelLabel')}
          <input
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder={hints?.exampleModel ? t('localRuntime.modelPlaceholder', { model: hints.exampleModel }) : t('localRuntime.modelPlaceholderGeneric', { brand })}
            disabled={locked}
            style={{ ...inputStyle, marginTop: 5 }}
          />
        </label>
        <label style={{ display: 'block', fontSize: 'var(--font-size-small)', color: 'var(--text-muted)' }}>
          {t('localRuntime.apiKeyLabel')}
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={t('localRuntime.apiKeyPlaceholder')}
            disabled={locked}
            style={{ ...inputStyle, marginTop: 5 }}
          />
        </label>
        <button
          type="button"
          onClick={save}
          disabled={locked || !baseUrl.trim() || !model.trim()}
          title={gate.title}
          style={{ ...buttonPrimary, alignSelf: 'flex-start', opacity: locked || !baseUrl.trim() || !model.trim() ? 0.5 : 1 }}
        >
          {busy ? t('saving') : configured ? t('replace') : t('save')}
        </button>
      </div>
    </div>
  );
}
