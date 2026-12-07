/** Billing history: the ledger and Stripe merged, newest first, with a Refund action on refundable charges. */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/useFormat';
import { AdminError, AdminLoading, useAdminData } from '../adminShared';
import { adminTenantDetailApi, type BillingHistoryRow, type TenantBillingHistory } from '@/lib/adminTenantDetailApi';
import { debitReasonKey, historyKindKey, historyStatusKey } from './tenantDetailLabels';
import { useLedgerAmount } from './useLedgerAmount';
import type { CollectionDescriptor } from '@/components/collection/descriptor';
import { LocalCollection } from '@/components/pm/LocalCollection';
import RefundDialog from './RefundDialog';

export default function TenantBillingHistoryTab({ tenantId, workspaceName }: { tenantId: number; workspaceName: string }) {
  const t = useTranslations('admin.tenantDetail.billing');
  const label = useTranslations('admin.tenantDetail');
  const fmt = useFormat();
  const ledgerAmount = useLedgerAmount();
  const { data, loading, error, reload } = useAdminData<TenantBillingHistory>(() => adminTenantDetailApi.billingHistory(tenantId), [tenantId]);
  const [refunding, setRefunding] = useState<BillingHistoryRow | null>(null);
  const [notice, setNotice] = useState('');

  if (loading && !data) return <AdminLoading />;
  if (error && !data) return <AdminError message={error} />;
  if (!data) return null;

  const amountOf = (row: BillingHistoryRow) =>
    row.source === 'stripe' ? fmt.money(row.amount / 100, (row.currency ?? 'usd').toUpperCase()) : ledgerAmount(row.amount, row.denomination ?? '');

  const currency = (row: BillingHistoryRow) => (row.currency ?? 'usd').toUpperCase();
  const kind = (row: BillingHistoryRow) => (
    <div>
      {label(historyKindKey(row.kind))}
      {row.description && <div className="text-muted">{row.description}</div>}
      {row.debits && row.debits.length > 0 && (
        <div className="text-muted">
          {fmt.list(row.debits.map((debit) => t('debit', { reason: label(debitReasonKey(debit.reason)), amount: ledgerAmount(debit.amount, row.denomination ?? '') })))}
        </div>
      )}
    </div>
  );
  const actions = (row: BillingHistoryRow) => (
    <span style={{ whiteSpace: 'nowrap' }}>
      {row.hostedInvoiceUrl && <a href={row.hostedInvoiceUrl} target="_blank" rel="noopener noreferrer">{t('viewInvoice')}</a>}{' '}
      {row.refundable && (
        <button type="button" className="btn-ghost" onClick={() => { setNotice(''); setRefunding(row); }}>{t('refund')}</button>
      )}
    </span>
  );
  const status = (row: BillingHistoryRow) => (row.status ? label(historyStatusKey(row.status)) : '');
  const refunded = (row: BillingHistoryRow) => (row.refundedCents > 0 ? fmt.money(row.refundedCents / 100, currency(row)) : '');
  const descriptor: CollectionDescriptor<BillingHistoryRow> = {
    entity: null,
    surfaceKey: 'admin.tenantDetail.billingHistory',
    rowId: (row) => row.id,
    label: (row) => label(historyKindKey(row.kind)),
    defaultView: 'table',
    defaultSort: { key: 'date', dir: 'desc' },
    emptyKey: 'empty',
    columns: [
      { key: 'date', header: t('date'), compare: (a, b) => a.occurredAt.localeCompare(b.occurredAt), cell: (row) => fmt.date(row.occurredAt) },
      { key: 'type', header: t('type'), cell: kind },
      { key: 'amount', header: t('amount'), compare: (a, b) => a.amount - b.amount, cell: amountOf },
      { key: 'status', header: t('statusHeader'), cell: status },
      { key: 'refunded', header: t('refunded'), compare: (a, b) => a.refundedCents - b.refundedCents, cell: refunded },
      { key: 'actions', header: t('actions'), align: 'end', cell: actions },
    ],
    card: (row) => (
      <div data-testid={`history-${row.id}`} style={{ display: 'grid', gap: 6 }}>
        <div className="text-muted">{fmt.date(row.occurredAt)}</div>
        {kind(row)}
        <div><strong>{amountOf(row)}</strong> {status(row)} {refunded(row)}</div>
        {actions(row)}
      </div>
    ),
  };

  return (
    <div>
      {!data.stripeAvailable && <p className="text-muted ui-text-small">{t('stripeUnavailable')}</p>}
      {notice && <div className="alert alert-success" role="status" style={{ marginBottom: 12 }}>{notice}</div>}
      {data.rows.length === 0 ? <p className="ui-text-body">{t('empty')}</p> : (
        <LocalCollection descriptor={descriptor} rows={data.rows} searchText={(row) => `${row.kind} ${row.description ?? ''} ${row.status ?? ''}`} />
      )}
      {refunding && (
        <RefundDialog
          tenantId={tenantId}
          workspaceName={workspaceName}
          row={refunding}
          onClose={() => setRefunding(null)}
          onRefunded={(result) => {
            setRefunding(null);
            setNotice(t('refundedNotice', { amount: fmt.money(result.amountCents / 100, 'USD') }));
            reload();
          }}
        />
      )}
    </div>
  );
}
