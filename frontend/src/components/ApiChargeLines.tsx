'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { apiBalanceApi, type ApiCharge } from '@/lib/apiBalanceClient';
import { useMoneyFormat } from '@/lib/useMoneyFormat';
import { useFormat } from '@/i18n/useFormat';
import { faultText } from '@/lib/apiClient';
import { LocalCollection } from '@/components/pm/LocalCollection';
import { apiChargeLinesDescriptor } from '@/components/apiChargeLinesDescriptor';

const PAGE_SIZE = 25;

/**
 * Every charged call, as the wallet saw it: model, tokens, what the vendor billed, then each fee
 * line (reason, wallet, amount). The same lines the API returns in its `x-builderforce-*` headers.
 * Renders nothing until there is a charged call to show.
 */
export function ApiChargeLines() {
  const t = useTranslations('apiChargeLines');
  const tReason = useTranslations('apiBalance');
  const { formatCents } = useMoneyFormat();
  const fmt = useFormat();
  const descriptor = useMemo(() => apiChargeLinesDescriptor(t, tReason, formatCents, fmt), [t, tReason, formatCents, fmt]);
  const [charges, setCharges] = useState<ApiCharge[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // The page whose read has settled; loading is "the page asked for is not it yet", derived rather than set in the effect.
  const [settledPage, setSettledPage] = useState(0);
  const loading = settledPage !== page;

  useEffect(() => {
    apiBalanceApi.charges({ page, limit: PAGE_SIZE })
      .then((result) => {
        setCharges((prev) => (page === 1 ? result.charges : [...prev, ...result.charges]));
        setTotal(result.total);
      })
      .catch((cause: unknown) => setError(faultText(cause, t('loadFailed'))))
      .finally(() => setSettledPage(page));
  }, [page, t]);

  if (error) return <p role="alert" style={{ color: 'var(--danger)', fontSize: 'var(--font-size-small)' }}>{error}</p>;
  if (!loading && charges.length === 0) return null;

  return (
    <section style={{ marginTop: 20 }} aria-labelledby="api-charge-lines-title">
      <h3 id="api-charge-lines-title" style={{ fontSize: 'var(--font-size-card-title)', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 6px' }}>{t('title')}</h3>
      <p style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-secondary)', margin: '0 0 10px' }}>{t('intro')}</p>
      <LocalCollection descriptor={descriptor} rows={charges} />
      {charges.length < total && (
        <button type="button" className="ui-button" disabled={loading} onClick={() => setPage((current) => current + 1)} style={{ marginTop: 10 }}>
          {t('loadMore')}
        </button>
      )}
    </section>
  );
}
