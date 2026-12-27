import { useTranslations } from 'next-intl';
import { useConfirm } from '@/components/ConfirmProvider';
import { millicentsToUsd } from '@/lib/spendLimits';
import { providerKeysApi, type ByoPrecedenceEntry, type ProviderAuthAlert, type ProviderAuthType } from '@/lib/builderforceApi';
import { useFormat } from '@/i18n/useFormat';
import { formatMoney } from '@/i18n/format';
import { LLM_PROVIDER_INFO, isLlmProvider, llmProviderInfo, type LlmProviderInfo } from '@builderforce/model-catalog';

/**
 * One provider's card config — the SHARED provider data (`@builderforce/model-catalog`:
 * brand, key placeholder, whether a subscription connect exists and how it finishes),
 * never a list restated here. Only `label` is host-shaped: a self-hosted runtime's brand
 * gets the localized "self-hosted" qualifier ({@link providerLabel}).
 */
export type ProviderConfig = LlmProviderInfo;

/**
 * The key-connect grid: every provider whose credential is a pasted key. Self-hosted
 * runtimes (`local_runtime`) are configured by base URL + model, not a key, so they get
 * their own form instead of a card here.
 */
export const PROVIDERS: readonly ProviderConfig[] = LLM_PROVIDER_INFO.filter((p) => p.credential === 'api_key');

/** The self-hosted runtimes — each gets the ONE {@link LocalRuntimeConnectionCard} form. */
export const LOCAL_RUNTIMES: readonly ProviderConfig[] = LLM_PROVIDER_INFO.filter((p) => p.credential === 'local_runtime');

export const wrapStyle: React.CSSProperties = {
  display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
};
export const dividerRow: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10, margin: '16px 0', color: 'var(--text-muted)', fontSize: 'var(--font-size-eyebrow)', fontWeight: 600,
};
export const dividerLine: React.CSSProperties = { flex: 1, height: 1, background: 'var(--border-subtle)' };

export type TFn = ReturnType<typeof useTranslations>;

/** Ledger millicents → a displayable USD amount. Sub-cent spend is real (the routing
 *  surcharge is 1¢/request, token costs are fractions), so it keeps 4 decimals rather than
 *  rounding a month of genuine usage to "$0.00". */
export function formatUsd(millicents: number): string {
  const usd = millicentsToUsd(millicents);
  const digits = usd >= 0.01 || usd === 0 ? 2 : 4;
  return formatMoney(usd, 'USD', undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/**
 * Display label for a provider — the literal brand, except a self-hosted runtime, whose
 * brand alone would read as the hosted product ("Ollama" vs "Ollama Cloud"), so it carries
 * the localized qualifier. THE one formatter every surface on this page uses.
 */
export function providerLabel(info: LlmProviderInfo, t: TFn): string {
  return info.credential === 'local_runtime' ? t('selfHostedLabel', { brand: info.label }) : info.label;
}

/**
 * Display label for ONE precedence entry — the single formatter the drawer list, the
 * toolbar chip and any future consumer share.
 *
 * It exists because the precedence list interleaves TWO kinds of rankable account
 * (a connected provider, and a named OpenRouter connection). Anything that formats only
 * the provider half reports a different leader than the list shows — the bug where a
 * tenant whose #1 was an OpenRouter connection saw the chip claim "Priority · Anthropic",
 * i.e. the account ranked SECOND.
 */
export function precedenceEntryLabel(entry: ByoPrecedenceEntry, t: TFn): string {
  return entry.kind === 'provider'
    ? providerLabel(llmProviderInfo(entry.provider), t)
    : `OpenRouter · ${entry.connection.label} (${entry.connection.models.length})`;
}

/** Label of the account that currently LEADS `refs`, or null when nothing is ranked.
 *  Falls back to a bare provider's brand name for a ref that isn't in `entries` yet
 *  (a just-connected provider, before the next list read). */
export function precedenceLeaderLabel(
  entries: readonly ByoPrecedenceEntry[],
  refs: readonly string[],
  t: TFn,
): string | null {
  const leader = refs[0];
  if (!leader) return null;
  const entry = entries.find((e) => e.ref === leader);
  if (entry) return precedenceEntryLabel(entry, t);
  return isLlmProvider(leader) ? providerLabel(llmProviderInfo(leader), t) : leader;
}

/**
 * "Reconnect this account" notice — the operator-facing end of the gateway's
 * auth-class failover signal.
 *
 * Rendered whenever a connected account was REJECTED on a recent call (401/403).
 * Nothing else on this page can show that: `● connected` only means a credential is
 * stored, and the diagnostic status only means it decrypts — a ChatGPT plan that
 * lapsed still satisfies both while 403ing every request. Until now the gateway
 * cooled the vendor, failed over, and the operator was never told, so the account
 * sat "connected" and unused indefinitely.
 *
 * Warning-coloured, not error: the request itself succeeded elsewhere, so this is
 * "your account isn't being used", not "something is broken". Uses the theme's
 * `--warning-*` triple with literal fallbacks so it reads in light AND dark, and
 * wraps freely so it doesn't overflow a 360px viewport.
 */
/** Failure reason → its remediation copy key. Typed as an exhaustive record so adding a
 *  reason to {@link ProviderAuthAlert} is a compile error until copy exists for it — the
 *  alternative (interpolating the reason into the key) silently renders a raw key the day
 *  the API grows a new one, and the reasons are snake_case while the catalog is camel. */
const ALERT_COPY_KEY: Record<ProviderAuthAlert['reason'], string> = {
  not_entitled: 'authAlert.notEntitled',
  rejected: 'authAlert.rejected',
  capacity: 'authAlert.capacity',
  unresolved: 'authAlert.unresolved',
};

/**
 * "What has this account actually served?" — the consumption line, shared by the provider
 * drawer and every OpenRouter registration.
 *
 * Health and USAGE are different questions and an operator needs both: a registration can be
 * perfectly healthy and have served nothing for a month (wrong model order, out-ranked by a
 * higher-precedence account), which no green chip will ever tell you. The window is passed in
 * rather than baked into the copy so both surfaces report the period their own API measured.
 */
export function UsageStrip({
  t, days, requests, tokens, lastUsedAt, children,
}: {
  t: TFn;
  days: number;
  requests: number;
  tokens: number;
  lastUsedAt: string | null;
  /** Extra billing detail appended by a caller that has one (an OpenRouter registration
   *  knows whose money paid; a provider credential does not). */
  children?: React.ReactNode;
}) {
  const fmt = useFormat();
  return (
    <div style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)', lineHeight: 1.5 }}>
      {t('diagnostic.usage', {
        days,
        requests: fmt.number(requests),
        tokens: fmt.number(tokens),
      })}
      {lastUsedAt ? t('diagnostic.lastUsed', { when: fmt.dateTime(lastUsedAt) }) : ''}
      {children}
    </div>
  );
}

/** Everything this notice reads off an alert. Deliberately narrower than either alert type
 *  so ONE notice renders a rejected provider account and a rejected OpenRouter registration
 *  — the remediation depends on the REASON, never on which kind of account it was. */
type RenderableAuthAlert = Pick<ProviderAuthAlert, 'reason' | 'status' | 'vendor'>;

export function AuthAlertNotice({ alert, t }: { alert: RenderableAuthAlert; t: TFn }) {
  const copyKey = alert.vendor === 'minimax' && alert.reason === 'capacity'
    ? 'authAlert.minimaxCapacity'
    : alert.vendor === 'kimi-code'
    ? alert.reason === 'not_entitled' ? 'authAlert.kimiNotEntitled'
      : alert.reason === 'capacity' ? 'authAlert.kimiCapacity'
      : ALERT_COPY_KEY[alert.reason]
    : alert.vendor === 'xai-oauth'
    ? alert.reason === 'not_entitled' ? 'authAlert.xaiNotEntitled'
      : alert.reason === 'capacity' ? 'authAlert.xaiCapacity'
      : ALERT_COPY_KEY[alert.reason]
    : ALERT_COPY_KEY[alert.reason];
  return (
    <div
      role="status"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'baseline',
        gap: 6,
        marginTop: 8,
        padding: '8px 10px',
        borderRadius: 'var(--radius-md)',
        fontSize: 'var(--font-size-eyebrow)',
        lineHeight: 1.5,
        background: 'var(--warning-bg, rgba(245,158,11,0.16))',
        color: 'var(--warning-text)',
        border: '1px solid var(--warning)',
      }}
    >
      <strong style={{ fontWeight: 700 }}>{t('authAlert.title')}</strong>
      <span style={{ minWidth: 0 }}>{t(copyKey, { status: alert.status })}</span>
    </div>
  );
}

/**
 * THE connection-status chip — grid card and details drawer both render this one
 * component, so they cannot disagree about whether an account is working.
 *
 * It deliberately reports HEALTH, not configuration. Both surfaces previously coloured
 * themselves green off "a credential is stored", which is why the Integrations page could
 * show five healthy-looking cards while Test connection failed on one of them: a lapsed
 * subscription, a rotated key and an out-of-credit account all keep a stored credential
 * that decrypts perfectly. When the daily sweep (or a dispatch, or the Test button) has
 * recorded an alert, this reads "needs attention" in warning colour instead — the chip
 * decides that itself from the alert, rather than taking a `healthy` prop a caller could
 * forget to pass.
 */
export function ProviderStatusChip({
  label, subscription, authType, alert, t, style,
}: {
  label: string;
  /** Subscription display name, for the OAuth wording. */
  subscription: string;
  authType: ProviderAuthType | null;
  alert?: ProviderAuthAlert;
  t: TFn;
  style?: React.CSSProperties;
}) {
  // The "needs attention" wording names the ACCOUNT, not the connected sentence: an
  // account that is stored but refused is not meaningfully "connected", and splicing the
  // two ("… connected — needs attention") reads as a contradiction.
  const text = authType === null ? t('status.notConnected')
    : alert?.reason === 'capacity' ? t('status.usageDepleted', { label: authType === 'oauth' ? subscription : label })
    : alert ? t('status.needsAttention', { label: authType === 'oauth' ? subscription : label })
    : authType === 'oauth' ? t('status.connected', { subscription })
    : t('status.keyConfigured', { label });
  const color = authType === null ? 'var(--text-muted)'
    : alert ? 'var(--warning-text)'
    : 'var(--success-text)';
  return <span style={{ fontSize: 'var(--font-size-small)', fontWeight: 650, color, ...style }}>{text}</span>;
}

/**
 * THE disconnect action for one BYO provider account — the confirm wording and the removal
 * call in a single place, shared by the grid card's Disconnect button and the drawer's.
 *
 * What an operator loses differs by how the account was connected (a Pro/Max subscription
 * vs a pasted key), so the wording branches; the moment two surfaces branch on that
 * separately they start warning about different consequences for the same click.
 *
 * Resolves `false` when the operator cancels, `true` once the credential is gone, and
 * throws when removal fails so each surface reports it the way it reports its other errors.
 */
export function useProviderDisconnect(t: TFn) {
  const confirm = useConfirm();
  return async (config: ProviderConfig, authType: ProviderAuthType | null): Promise<boolean> => {
    const message = authType === 'oauth'
      ? t('confirmRemoveSubscription', { subscription: config.subscription !== null ? t(`provider.${config.id}.subscription`) : config.label })
      : t('confirmRemoveKey', { label: config.label });
    if (!(await confirm({ message, destructive: true }))) return false;
    await providerKeysApi.remove(config.id);
    return true;
  };
}
