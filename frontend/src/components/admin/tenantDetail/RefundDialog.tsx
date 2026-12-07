/**
 * The REFUND confirmation — a terminal approval, so a centered modal. Amount (default: all that is
 * left, partial allowed), a reason, and a typed confirmation (the workspace name or the amount).
 * It previews the ledger clawback the processor's webhook will write, with the same shared rule
 * the api uses (`refundClawbackUnits`). One nonce per open dialog: a double-click is one refund.
 */
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { refundClawbackUnits } from '@builderforce/spend-contract';
import { REFUND_REASONS } from '@builderforce/operations-contract';
import { ModalOverlay } from '@/components/ui/ModalOverlay';
import { useFormat } from '@/i18n/useFormat';
import { ApiRequestError } from '@/lib/apiClient';
import { centsToDollarsInput, dollarsToCents } from '@/lib/apiTopUpAmount';
import {
  adminTenantDetailApi,
  type AdminRefundResult,
  type BillingHistoryRow,
  type RefundReason,
} from '@/lib/adminTenantDetailApi';
import { refundErrorKey, refundReasonKey } from './tenantDetailLabels';
import { useLedgerAmount } from './useLedgerAmount';

interface RefundDialogProps {
  tenantId: number;
  workspaceName: string;
  row: BillingHistoryRow;
  onClose: () => void;
  onRefunded: (result: AdminRefundResult) => void;
}

const newNonce = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Whole cents from a typed dollar amount; null when it is not a positive amount. */
function centsOf(text: string): number | null {
  const cents = dollarsToCents(text);
  return cents != null && cents > 0 ? cents : null;
}

export default function RefundDialog({ tenantId, workspaceName, row, onClose, onRefunded }: RefundDialogProps) {
  const t = useTranslations('admin.tenantDetail.refund');
  const label = useTranslations('admin.tenantDetail');
  const fmt = useFormat();
  const ledgerAmount = useLedgerAmount();
  const nonce = useMemo(() => newNonce(), []);
  const remaining = row.remainingRefundableCents;
  const [amountText, setAmountText] = useState(centsToDollarsInput(remaining));
  const [reason, setReason] = useState<RefundReason>('requested_by_customer');
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const cents = centsOf(amountText);
  const tooMuch = cents != null && cents > remaining;
  const confirmed = confirmText.trim() !== '' && (confirmText.trim() === workspaceName.trim() || centsOf(confirmText) === cents);
  const money = (value: number) => fmt.money(value / 100, (row.currency ?? 'usd').toUpperCase());

  const clawback = row.clawback;
  const clawbackText = !clawback || cents == null ? t('clawbackNone')
    : clawback.rule === 'plan_period'
      ? (row.refundedCents + cents >= row.amount ? t('clawbackPlan', { amount: ledgerAmount(clawback.units, clawback.denomination) }) : t('clawbackPlanPartial'))
      : t('clawbackPack', { amount: ledgerAmount(refundClawbackUnits(clawback.units, row.refundedCents + cents, row.amount) - refundClawbackUnits(clawback.units, row.refundedCents, row.amount), clawback.denomination) });

  const submit = async () => {
    if (cents == null || tooMuch || !confirmed || !row.paymentRef) return;
    setBusy(true);
    setError('');
    try {
      onRefunded(await adminTenantDetailApi.refund(tenantId, {
        paymentRef: row.paymentRef,
        ...(cents === remaining ? {} : { amountCents: cents }),
        reason,
        nonce,
      }));
    } catch (e) {
      const code = e instanceof ApiRequestError ? e.code : undefined;
      setError(label(refundErrorKey(code ?? '')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalOverlay onDismiss={busy ? undefined : onClose} labelledBy="refund-dialog-title">
      <div style={{ width: 'min(460px, 92vw)', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="refund-dialog">
        <h2 id="refund-dialog-title" className="ui-text-card-title" style={{ margin: 0 }}>{t('title')}</h2>
        <p className="text-muted ui-text-small" style={{ margin: 0 }}>
          {t('summary', { ref: row.paymentRef ?? '', charged: money(row.amount), remaining: money(remaining) })}
        </p>
        <label className="ui-text-small">
          {t('amountLabel')}
          <input className="admin-select" style={{ width: '100%' }} inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} aria-invalid={tooMuch || cents == null} />
        </label>
        {tooMuch && <div className="admin-error">{t('tooMuch', { remaining: money(remaining) })}</div>}
        <label className="ui-text-small">
          {t('reasonLabel')}
          <select className="admin-select" style={{ width: '100%' }} value={reason} onChange={(e) => setReason(e.target.value as RefundReason)}>
            {REFUND_REASONS.map((value) => <option key={value} value={value}>{label(refundReasonKey(value))}</option>)}
          </select>
        </label>
        <p className="ui-text-small" style={{ margin: 0 }} data-testid="refund-clawback">{clawbackText}</p>
        <label className="ui-text-small">
          {t('confirmLabel', { name: workspaceName, amount: amountText })}
          <input className="admin-select" style={{ width: '100%' }} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
        </label>
        {error && <div className="admin-error" role="alert">{error}</div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>{t('cancel')}</button>
          <button type="button" className="admin-tab active" onClick={submit} disabled={busy || cents == null || tooMuch || !confirmed}>
            {busy ? t('submitting') : t('submit', { amount: cents == null ? '' : money(cents) })}
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
