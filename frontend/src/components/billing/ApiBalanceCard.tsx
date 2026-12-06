'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import { apiBalanceApi, type ApiBalance } from '@/lib/apiBalanceClient';
import { checkTopUp } from '@/lib/apiTopUpAmount';
import { API_BALANCE_CHANGED } from '@/lib/prepaidReturns';
import { useApiPriceCard } from '@/lib/useApiPriceCard';
import { useMoneyFormat } from '@/lib/useMoneyFormat';
import { useFormat } from '@/i18n/useFormat';
import { faultText } from '@/lib/apiClient';
import { ApiAutoReloadPanel } from './ApiAutoReloadPanel';
import { ApiStatementPanel } from './ApiStatementPanel';

const defaultRedirect = (url: string) => { window.location.href = url; };

/**
 * The prepaid API wallet on Billing: balance, holds, the next expiry, a top-up (Stripe Checkout),
 * and the two secondary views (auto-reload settings, monthly statement) as slide-out panels.
 * The minimum top-up is read from the public price card, so it can never disagree with checkout.
 */
export function ApiBalanceCard({ redirectTo = defaultRedirect }: { redirectTo?: (url: string) => void }) {
  const t = useTranslations('apiBalance');
  const { formatCents } = useMoneyFormat();
  const fmt = useFormat();
  const { card } = useApiPriceCard();
  const [balance, setBalance] = useState<ApiBalance | null>(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<'autoReload' | 'statement' | null>(null);

  const load = useCallback(() => {
    apiBalanceApi.balance().then(setBalance).catch((cause: unknown) => setError(faultText(cause, t('loadFailed'))));
  }, [t]);
  useEffect(load, [load]);
  // A top-up that just settled (the return notice) moves the balance: reload it.
  useEffect(() => {
    window.addEventListener(API_BALANCE_CHANGED, load);
    return () => window.removeEventListener(API_BALANCE_CHANGED, load);
  }, [load]);

  const minimumCents = card?.minimumTopUpCents ?? null;
  const check = minimumCents === null ? null : checkTopUp(amount, minimumCents);
  const belowMinimum = amount !== '' && check !== null && !check.ok;

  const startTopUp = async () => {
    if (!check || !check.ok) return;
    setBusy(true);
    setError(null);
    try {
      const { url } = await apiBalanceApi.topUp(check.cents);
      redirectTo(url);
    } catch (cause) {
      setError(faultText(cause, t('topUpFailed')));
      setBusy(false);
    }
  };

  return (
    <section className="ui-surface ui-surface--pad-lg" style={{ marginBottom: 20 }} aria-labelledby="api-balance-title">
      <h2 id="api-balance-title" style={titleStyle}>{t('title')}</h2>
      <p style={hintStyle}>{t('intro')}</p>

      {balance && (
        <dl style={{ display: 'grid', gap: 6, margin: '0 0 14px' }}>
          <Row label={t('balance')} value={formatCents(balance.balanceCents)} strong />
          <Row label={t('holds')} value={formatCents(balance.holdsCents)} />
          {balance.nextExpiry && (
            <Row
              label={t('expiry')}
              value={t('expiryValue', { amount: formatCents(balance.nextExpiry.amountCents), date: fmt.dateTime(balance.nextExpiry.at) })}
            />
          )}
        </dl>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 160px', minWidth: 0 }}>
          <span style={hintStyle}>{t('amountLabel')}</span>
          <input
            type="text"
            inputMode="decimal"
            className="ui-input"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            aria-invalid={belowMinimum || undefined}
            aria-describedby="api-topup-hint"
          />
        </label>
        <Button variant="primary" onClick={() => void startTopUp()} disabled={busy || !check || !check.ok} loading={busy}>
          {t('topUp')}
        </Button>
      </div>
      <div id="api-topup-hint" role={belowMinimum ? 'alert' : undefined} style={{ ...hintStyle, color: belowMinimum ? 'var(--danger)' : 'var(--text-secondary)', marginTop: 6 }}>
        {minimumCents !== null && t('minimumHint', { minimum: formatCents(minimumCents) })}
      </div>

      {balance?.blocked && <p role="status" style={{ ...hintStyle, color: 'var(--danger)' }}>{t('blockedHint')}</p>}

      {error && <p role="alert" style={{ color: 'var(--danger)', fontSize: 'var(--font-size-small)' }}>{error}</p>}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
        <Button size="sm" onClick={() => setPanel('autoReload')}>{t('autoReload')}</Button>
        <Button size="sm" onClick={() => setPanel('statement')}>{t('statement')}</Button>
      </div>

      <ApiAutoReloadPanel open={panel === 'autoReload'} onClose={() => setPanel(null)} />
      <ApiStatementPanel open={panel === 'statement'} onClose={() => setPanel(null)} />
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 'var(--font-size-body)' }}>
      <dt style={{ color: 'var(--text-muted)' }}>{label}</dt>
      <dd style={{ margin: 0, color: 'var(--text-primary)', fontWeight: strong ? 700 : 400 }}>{value}</dd>
    </div>
  );
}

const titleStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-card-title)', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 6px',
};
const hintStyle: React.CSSProperties = { fontSize: 'var(--font-size-small)', color: 'var(--text-secondary)', margin: '0 0 10px' };
