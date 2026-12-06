'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { apiBalanceApi, type ApiCharge } from '@/lib/apiBalanceClient';
import { useMoneyFormat } from '@/lib/useMoneyFormat';
import { useFormat } from '@/i18n/useFormat';
import { faultText } from '@/lib/apiClient';
import { tableWrapStyle, tableStyle, theadRowStyle, thStyle, trStyle, tdStyle, tdMutedStyle } from '@/components/dataTableStyles';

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
  const [charges, setCharges] = useState<ApiCharge[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiBalanceApi.charges({ page, limit: PAGE_SIZE })
      .then((result) => {
        setCharges((prev) => (page === 1 ? result.charges : [...prev, ...result.charges]));
        setTotal(result.total);
      })
      .catch((cause: unknown) => setError(faultText(cause, t('loadFailed'))))
      .finally(() => setLoading(false));
  }, [page, t]);

  if (error) return <p role="alert" style={{ color: 'var(--danger)', fontSize: 'var(--font-size-small)' }}>{error}</p>;
  if (!loading && charges.length === 0) return null;

  return (
    <section style={{ marginTop: 20 }} aria-labelledby="api-charge-lines-title">
      <h3 id="api-charge-lines-title" style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 6px' }}>{t('title')}</h3>
      <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 10px' }}>{t('intro')}</p>
      <div style={tableWrapStyle}>
        <table style={tableStyle}>
          <thead>
            <tr style={theadRowStyle}>
              <th style={thStyle}>{t('colWhen')}</th>
              <th style={thStyle}>{t('colModel')}</th>
              <th style={thStyle}>{t('colTokens')}</th>
              <th style={thStyle}>{t('colBilled')}</th>
              <th style={thStyle}>{t('colLines')}</th>
            </tr>
          </thead>
          <tbody>
            {charges.map((charge) => (
              <tr key={charge.id} style={trStyle}>
                <td style={tdMutedStyle}>{fmt.dateTime(charge.createdAt)}</td>
                <td style={{ ...tdStyle, fontFamily: 'var(--font-mono)' }}>{charge.model}</td>
                <td style={tdMutedStyle}>{t('tokens', { input: charge.promptTokens, output: charge.completionTokens })}</td>
                <td style={tdMutedStyle}>{charge.billedCostCents == null ? t('estimated') : formatCents(charge.billedCostCents, { maximumFractionDigits: 4 })}</td>
                <td style={tdStyle}>
                  {charge.lines.map((line) => (
                    <div key={`${line.wallet}-${line.reason}`}>
                      {t('line', {
                        reason: tReason(`reason.${line.reason}`),
                        wallet: t(`wallet.${line.wallet}`),
                        amount: formatCents(line.amountCents, { maximumFractionDigits: 4 }),
                      })}
                    </div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {charges.length < total && (
        <button type="button" className="ui-button" disabled={loading} onClick={() => setPage((current) => current + 1)} style={{ marginTop: 10 }}>
          {t('loadMore')}
        </button>
      )}
    </section>
  );
}
