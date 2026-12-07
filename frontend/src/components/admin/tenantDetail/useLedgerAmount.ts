/** Formats a ledger amount in its own unit: US cents as money, any other unit as "<n> <unit>". */
import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/useFormat';
import { LEDGER_DENOMINATIONS, denominationKey } from './tenantDetailLabels';

export function useLedgerAmount(): (amount: number, denomination: string) => string {
  const t = useTranslations('admin.tenantDetail');
  const fmt = useFormat();
  return useCallback((amount: number, denomination: string) => (
    LEDGER_DENOMINATIONS[denomination]?.cents
      ? fmt.money(amount / 100, 'USD')
      : t('amountUnits', { amount: fmt.number(amount), unit: t(denominationKey(denomination)) })
  ), [t, fmt]);
}
