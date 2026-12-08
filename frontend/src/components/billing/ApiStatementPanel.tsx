import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { SlideOutPanel } from '@/components/SlideOutPanel';
import { apiBalanceApi, type ApiStatement } from '@/lib/apiBalanceClient';
import { useMoneyFormat } from '@/lib/useMoneyFormat';
import { faultText } from '@/lib/apiClient';
import { DefLine } from './DefLine';

/** The month's statement for the API wallet: opening balance, top-ups, debits by reason, closing balance. */
export function ApiStatementPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations('apiBalance');
  const { formatCents } = useMoneyFormat();
  const [statement, setStatement] = useState<ApiStatement | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Each opening starts without the last opening's error (state adjusted during render, not in an effect).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setError(null);
  }

  useEffect(() => {
    if (!open) return;
    apiBalanceApi.statement().then(setStatement).catch((cause: unknown) => setError(faultText(cause, t('loadFailed'))));
  }, [open, t]);

  return (
    <SlideOutPanel open={open} onClose={onClose} title={t('statementTitle')} width="sheet">
      {error && <p role="alert" style={{ color: 'var(--danger)', fontSize: 'var(--font-size-small)' }}>{error}</p>}
      {statement && (
        <dl style={{ display: 'grid', gap: 8, margin: 0 }}>
          <DefLine ruled label={t('statementMonth')} value={statement.month} />
          <DefLine ruled label={t('statementOpening')} value={formatCents(statement.openingCents)} />
          <DefLine ruled label={t('statementTopUps')} value={formatCents(statement.topUpsCents)} />
          {statement.refundsCents !== 0 && <DefLine ruled label={t('statementRefunds')} value={formatCents(statement.refundsCents)} />}
          {statement.debits.map((debit) => (
            <DefLine ruled key={debit.reason} label={t(`reason.${debit.reason}`)} value={formatCents(-debit.amountCents)} />
          ))}
          <DefLine ruled label={t('statementClosing')} value={formatCents(statement.closingCents)} strong />
        </dl>
      )}
    </SlideOutPanel>
  );
}
