import { useEffect, useMemo, useState } from 'react';
import { useConfirm } from '@/components/ConfirmProvider';
import { ReorderableList } from '@/components/llm/ReorderableList';
import { ConnectionRoleNotice } from '@/components/llm/ConnectionRoleNotice';
import { ConnectionTestButton, ConnectionTestNote } from '@/components/llm/ConnectionTestButton';
import { buttonDanger, buttonPrimary, cardStyle, inputStyle, sectionTitle } from '@/components/llm/providerKeysStyles';
import { ProbeResultLine, useProbeRunner, type ProbeVerdict } from '@/components/llm/ProviderProbeVerdict';
import { openRouterConnectionsApi, type ConnectionAuthAlert, type OpenRouterCatalogModel, type OpenRouterConnection } from '@/lib/builderforceApi';
import { faultMessage } from '@/lib/apiClient';
import { useErrorMessage } from '@/i18n/useErrorMessage';
import { useManagerGate } from '@/lib/useDeveloperGate';
import { type TFn, formatUsd, UsageStrip, AuthAlertNotice } from '@/components/llm/providerConnectionDetails';

export function OpenRouterConnectionsPanel({
  connections,
  usageWindowDays,
  onChanged,
  onHealthChange,
  t,
}: {
  connections: OpenRouterConnection[];
  /** Rolling window the server measured the usage over — reported rather than assumed, so
   *  the copy can never claim a period the numbers don't cover. */
  usageWindowDays: number;
  onChanged: () => Promise<unknown>;
  /** Report a fresh health verdict (from a probe) up so the grid card repaints too. */
  onHealthChange: (connectionId: number, alert: ConnectionAuthAlert | null) => void;
  t: TFn;
}) {
  const errorMessage = useErrorMessage();
  const [catalog, setCatalog] = useState<OpenRouterCatalogModel[]>([]);
  const [editing, setEditing] = useState<OpenRouterConnection | null>(null);
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Per-connection probe state, keyed by id: a tenant may hold up to 20 registrations and
  // testing one must not blank out or block the verdict on another.
  const [testingId, setTestingId] = useState<number | null>(null);
  const [testResults, setTestResults] = useState<Record<number, ProbeVerdict>>({});
  const gate = useManagerGate('integrations.manage');
  const locked = busy || !gate.allowed;
  const lockedOpacity = gate.allowed ? 1 : 0.5;
  const confirm = useConfirm();
  const runProbe = useProbeRunner(t);

  useEffect(() => {
    void openRouterConnectionsApi.catalog()
      .then((result) => setCatalog(result.data ?? []))
      .catch((e: Error) => setError(errorMessage(e)));
  }, [errorMessage]);

  const begin = (connection?: OpenRouterConnection) => {
    setEditing(connection ?? null);
    setCreating(true);
    setLabel(connection?.label ?? '');
    setSelected(connection?.models ?? []);
    setApiKey('');
    setClearKey(false);
    setSearch('');
    setError(null);
  };

  const cancel = () => {
    setCreating(false);
    setEditing(null);
    setError(null);
  };

  const toggleModel = (id: string) => {
    setSelected((current) =>
      current.includes(id) ? current.filter((model) => model !== id) : [...current, id]);
  };

  const save = async () => {
    if (!label.trim() || selected.length === 0) {
      setError(t('openRouter.validation'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = {
        label: label.trim(),
        models: selected,
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        ...(clearKey ? { clearKey: true } : {}),
      };
      if (editing) await openRouterConnectionsApi.update(editing.id, body);
      else await openRouterConnectionsApi.create(body);
      cancel();
      await onChanged();
    } catch (e) {
      setError(faultMessage(e, t('openRouter.saveError')));
    } finally {
      setBusy(false);
    }
  };

  /** Probe ONE registration — the same round trip the provider cards make, so an operator
   *  can tell "registered" from "actually serving" without dispatching a real agent run. */
  const testConnection = async (connection: OpenRouterConnection) => {
    setTestingId(connection.id);
    setError(null);
    try {
      const { verdict, result } = await runProbe(connection.label, () => openRouterConnectionsApi.test(connection.id));
      setTestResults((prev) => ({ ...prev, [connection.id]: verdict }));
      // Repaint from THIS verdict — the probe just wrote (or cleared) the alert server-side,
      // so the row and the grid card behind the drawer would otherwise keep showing the
      // stale colour until the next full refresh.
      if (result) onHealthChange(connection.id, result.authAlert ?? null);
    } finally {
      setTestingId(null);
    }
  };

  const remove = async (connection: OpenRouterConnection) => {
    if (!(await confirm(t('openRouter.confirmRemove', { label: connection.label })))) return;
    setBusy(true);
    try {
      await openRouterConnectionsApi.remove(connection.id);
      await onChanged();
    } catch (e) {
      setError(faultMessage(e, t('openRouter.removeError')));
    } finally {
      setBusy(false);
    }
  };

  const query = search.trim().toLowerCase();
  const visibleModels = catalog
    .filter((model) => !query || `${model.name} ${model.id} ${model.provider}`.toLowerCase().includes(query))
    .slice(0, 100);

  // One pass over the (≈400-entry) catalog per catalog change, not one linear scan per
  // selected row per render.
  const catalogNames = useMemo(() => new Map(catalog.map((model) => [model.id, model.name])), [catalog]);
  // The id is what actually routes, so it is always shown; the friendly name is a prefix
  // when we have one. A selected id absent from the catalog (retired upstream, or hand-added
  // via the API) still renders — as its bare id, which is the honest thing to show.
  const modelLabels: Record<string, string> = Object.fromEntries(
    selected.map((id) => {
      const name = catalogNames.get(id);
      return [id, name && name !== id ? `${name} · ${id}` : id];
    }),
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <div style={sectionTitle}>{t('openRouter.title')}</div>
        <p style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)', margin: '0 0 12px' }}>
          {t('openRouter.subtitle')}
        </p>
        <ConnectionRoleNotice />
        <button type="button" style={{ ...buttonPrimary, opacity: lockedOpacity }} onClick={() => begin()} disabled={locked} title={gate.title}>
          {t('openRouter.add')}
        </button>
        {/* Stated once for the whole panel, above the rows each Test button sits on. */}
        <ConnectionTestNote t={t} />
      </div>

      {connections.map((connection) => (
        <div key={connection.id} style={{ ...cardStyle, padding: 14 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 180 }}>
              <div style={sectionTitle}>{connection.label}</div>
              <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)' }}>
                {t('openRouter.modelCount', { count: connection.models.length })}
                {' · '}
                {connection.hasKey ? t('openRouter.ownKey') : t('openRouter.managedKey')}
              </div>
              <div style={{ marginTop: 7, fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-secondary)', wordBreak: 'break-word' }}>
                {connection.models.join(' → ')}
              </div>
              {/* Consumption sits beside health because "healthy" and "being used" are
                  different questions, and a registration that has served nothing in the
                  window is its own kind of problem. */}
              <div style={{ marginTop: 7 }}>
                <UsageStrip
                  t={t}
                  days={usageWindowDays}
                  requests={connection.usage?.requests ?? 0}
                  tokens={connection.usage?.tokens ?? 0}
                  lastUsedAt={connection.usage?.lastUsedAt ?? null}
                >
                  {/* WHOSE money, spelled out. On a keyed registration our ledger only ever
                      holds the routing surcharge — the tokens are billed by OpenRouter to
                      the tenant's own account and are visible on their dashboard, not ours.
                      Printing one number without saying which is how "$0.02" gets read as
                      the whole cost of the month. */}
                  <span style={{ display: 'block', marginTop: 3 }}>
                    {connection.hasKey
                      ? t('openRouter.costOwnKey', { cost: formatUsd(connection.usage?.costMillicents ?? 0) })
                      : t('openRouter.costManaged', { cost: formatUsd(connection.usage?.costMillicents ?? 0) })}
                  </span>
                </UsageStrip>
              </div>
              {/* The registration is stored and looks healthy, but the gateway (or the daily
                  sweep) saw it rejected — the reason this "connected" account serves nothing. */}
              {connection.authAlert && <AuthAlertNotice alert={connection.authAlert} t={t} />}
            </div>
            <ConnectionTestButton testing={testingId === connection.id} onTest={() => void testConnection(connection)} t={t} />
            <button type="button" style={{ ...buttonPrimary, opacity: lockedOpacity }} disabled={!gate.allowed} title={gate.title} onClick={() => begin(connection)}>{t('openRouter.edit')}</button>
            <button type="button" style={{ ...buttonDanger, opacity: lockedOpacity }} disabled={!gate.allowed} title={gate.title} onClick={() => void remove(connection)}>{t('remove')}</button>
          </div>
          {testResults[connection.id] && <ProbeResultLine result={testResults[connection.id]!} t={t} />}
        </div>
      ))}

      {connections.length === 0 && !creating && (
        <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-muted)' }}>{t('openRouter.empty')}</div>
      )}

      {creating && (
        <div style={{ ...cardStyle, borderColor: 'var(--accent, var(--border-subtle))' }}>
          <div style={sectionTitle}>{editing ? t('openRouter.editTitle') : t('openRouter.createTitle')}</div>
          <label style={{ display: 'block', fontSize: 'var(--font-size-small)', color: 'var(--text-muted)', marginBottom: 10 }}>
            {t('openRouter.name')}
            <input value={label} onChange={(e) => setLabel(e.target.value)} style={{ ...inputStyle, marginTop: 5 }} />
          </label>
          <label style={{ display: 'block', fontSize: 'var(--font-size-small)', color: 'var(--text-muted)', marginBottom: 10 }}>
            {t('openRouter.apiKey')}
            <input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="sk-or-v1-…" style={{ ...inputStyle, marginTop: 5 }} />
          </label>
          {editing?.hasKey && (
            <label style={{ display: 'flex', gap: 7, alignItems: 'center', fontSize: 'var(--font-size-small)', color: 'var(--text-muted)', marginBottom: 12 }}>
              <input type="checkbox" checked={clearKey} onChange={(e) => setClearKey(e.target.checked)} />
              {t('openRouter.clearKey')}
            </label>
          )}
          <div style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)', marginBottom: 12 }}>{t('openRouter.billing')}</div>

          {/* ORDER IS ROUTING, not presentation: this list is the cascade seed — position 1
              is what agents run and what Test connection probes, and the rest are the
              failover chain in order. Ticking boxes in a 400-row catalog can express WHICH
              models, never WHICH FIRST, so the selection gets its own ranked editor. */}
          {selected.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 'var(--font-size-small)', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
                {t('openRouter.orderTitle')}
              </div>
              <p style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)', margin: '0 0 8px' }}>{t('openRouter.orderHint')}</p>
              <ReorderableList
                keys={selected}
                labels={modelLabels}
                onReorder={setSelected}
                onRemove={(id) => setSelected((current) => current.filter((model) => model !== id))}
              />
            </div>
          )}

          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('openRouter.search')}
            style={{ ...inputStyle, marginBottom: 8 }}
          />
          <div style={{ maxHeight: 320, overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
            {visibleModels.map((model) => (
              <label key={model.id} style={{ display: 'flex', gap: 9, padding: '8px 10px', borderBottom: '1px solid var(--border-subtle)', cursor: 'pointer' }}>
                <input type="checkbox" checked={selected.includes(model.id)} onChange={() => toggleModel(model.id)} />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 'var(--font-size-small)', fontWeight: 600, color: 'var(--text-primary)' }}>{model.name}</span>
                  <span style={{ display: 'block', fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)', wordBreak: 'break-all' }}>{model.id}</span>
                </span>
              </label>
            ))}
          </div>
          <div style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)', marginTop: 7 }}>
            {t('openRouter.selected', { count: selected.length })}
          </div>
          {error && <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--coral-bright)', marginTop: 9 }}>{error}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button type="button" style={{ ...buttonPrimary, opacity: locked ? 0.5 : 1 }} disabled={locked} title={gate.title} onClick={() => void save()}>{busy ? t('saving') : t('save')}</button>
            <button type="button" style={{ ...buttonPrimary, background: 'none' }} disabled={busy} onClick={cancel}>{t('cancel')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
