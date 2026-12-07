import type { CSSProperties } from 'react';
import type { useTranslations } from 'next-intl';
import type { CollectionDescriptor } from '@/components/collection/descriptor';
import type { Formatter } from '@/i18n/format';
import type { ApiCharge } from '@/lib/apiBalanceClient';
import type { MoneyFormatters } from '@/lib/useMoneyFormat';

/**
 * The charged-call list (`ApiChargeLines`) as a descriptor for the ONE shared `<Collection>`:
 * model, tokens, what the vendor billed, and each fee line the wallet was debited. A read-only,
 * in-memory catalog (`entity: null`) — the pages already fetched are the rows.
 */

type T = ReturnType<typeof useTranslations>;

const monoStyle: CSSProperties = { fontFamily: 'var(--font-mono)', overflowWrap: 'anywhere' };
const mutedStyle: CSSProperties = { color: 'var(--text-secondary)' };
const byNumber = (pick: (charge: ApiCharge) => number) => (a: ApiCharge, b: ApiCharge) => pick(a) - pick(b);

export function apiChargeLinesDescriptor(
  t: T,
  tReason: T,
  formatCents: MoneyFormatters['formatCents'],
  fmt: Formatter,
): CollectionDescriptor<ApiCharge> {
  const tokens = (charge: ApiCharge) => t('tokens', { input: charge.promptTokens, output: charge.completionTokens });
  const billed = (charge: ApiCharge) => (
    charge.billedCostCents == null ? t('estimated') : formatCents(charge.billedCostCents, { maximumFractionDigits: 4 })
  );
  const lines = (charge: ApiCharge) => charge.lines.map((line) => (
    <div key={`${line.wallet}-${line.reason}`}>
      {t('line', {
        reason: tReason(`reason.${line.reason}`),
        wallet: t(`wallet.${line.wallet}`),
        amount: formatCents(line.amountCents, { maximumFractionDigits: 4 }),
      })}
    </div>
  ));
  return {
    entity: null,
    surfaceKey: 'insights.apiChargeLines',
    rowId: (charge) => charge.id,
    label: (charge) => charge.model,
    defaultView: 'table',
    defaultSort: { key: 'createdAt', dir: 'desc' },
    emptyKey: 'empty',
    columns: [
      { key: 'createdAt', header: t('colWhen'), compare: (a, b) => a.createdAt.localeCompare(b.createdAt), cell: (charge) => <span style={mutedStyle}>{fmt.dateTime(charge.createdAt)}</span> },
      { key: 'model', header: t('colModel'), compare: (a, b) => a.model.localeCompare(b.model), cell: (charge) => <span style={monoStyle}>{charge.model}</span> },
      { key: 'tokens', header: t('colTokens'), compare: byNumber((charge) => charge.promptTokens + charge.completionTokens), cell: (charge) => <span style={mutedStyle}>{tokens(charge)}</span> },
      { key: 'billed', header: t('colBilled'), compare: byNumber((charge) => charge.billedCostCents ?? -1), cell: (charge) => <span style={mutedStyle}>{billed(charge)}</span> },
      { key: 'lines', header: t('colLines'), cell: lines },
    ],
    card: (charge) => (
      <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
        <span style={monoStyle}>{charge.model}</span>
        <span style={mutedStyle}>{fmt.dateTime(charge.createdAt)} · {tokens(charge)} · {billed(charge)}</span>
        {lines(charge)}
      </div>
    ),
  };
}
