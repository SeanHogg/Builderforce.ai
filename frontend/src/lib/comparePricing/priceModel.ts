/**
 * The price table as DATA: columns and rows of already-formatted text, built
 * from the researched competitor rows and Builderforce's own live documents.
 *
 * Pure, so the table's content is testable without React, and so the leaf
 * pages, the arena tab, the `/pricing` strip and the blog embed all show the
 * same cells. Builderforce's column is derived ONLY from `GET /api/pricing`
 * (plans) and `GET /api/pricing/api` (gateway): no Builderforce number is typed
 * here, so the table cannot drift from what checkout charges.
 *
 * Words come from the catalog (`compare.pricing.*`) through `t`; numbers are
 * formatted per locale through the injected formatters.
 */
import type { ApiPriceCard } from '@/lib/apiPricingClient';
import { limitOf, planOf, type PricingContract } from '@/lib/pricingContract';
import type { CompetitorPricingRow } from '@builderforce/compare-pricing';
import type { PriceScope } from './priceScope';

export type PriceTranslate = (key: string, values?: Record<string, string | number>) => string;

export interface PriceFormatters {
  /** Whole-dollar-friendly money, MAJOR units. */
  money: (usd: number) => string;
  number: (value: number) => string;
  /** A percentage given as a percent figure (`5.5` for 5.5%). */
  percent: (pct: number) => string;
  /** A calendar date (`YYYY-MM-DD`) in the reader's locale. */
  date: (iso: string) => string;
}

/** Where a vendor cell's number came from. */
export interface PriceCellSource {
  /** "Prices checked 5 Dec 2026". */
  checked: string;
  href: string;
  /** The link text. */
  linkText: string;
  /** The link's accessible name (names the vendor). */
  linkLabel: string;
}

export interface PriceCell {
  text: string;
  /** A second, smaller line. */
  note?: string;
  source?: PriceCellSource;
  /** An absent value, shown as a dash. */
  missing?: boolean;
}

export interface PriceColumn {
  key: string;
  label: string;
  isUs: boolean;
}

export interface PriceRow {
  id: string;
  label: string;
  /** One cell per column, in column order. */
  cells: PriceCell[];
}

export interface PriceModel {
  columns: PriceColumn[];
  rows: PriceRow[];
}

export interface PriceModelInput {
  scope: PriceScope;
  /** Builderforce's name, the first column. */
  usLabel: string;
  /** `GET /api/pricing`; `null` until it has loaded. */
  contract: PricingContract | null;
  /** `GET /api/pricing/api`; `null` until it has loaded. */
  card: ApiPriceCard | null;
  t: PriceTranslate;
  fmt: PriceFormatters;
}

const MISSING: PriceCell = { text: '—', missing: true };
const cell = (text: string, extra: Partial<PriceCell> = {}): PriceCell => ({ text, ...extra });

type RowBuilder = (column: { row: CompetitorPricingRow; label: string }, helpers: Helpers) => PriceCell;
type UsBuilder = (helpers: Helpers) => PriceCell;

interface Helpers {
  t: PriceTranslate;
  fmt: PriceFormatters;
  contract: PricingContract | null;
  card: ApiPriceCard | null;
}

interface RowSpec {
  id: string;
  /** Builderforce's cell. */
  us: UsBuilder;
  /** A vendor's cell, WITHOUT its source (added once, here, for every data cell). */
  them: RowBuilder;
}

const perMonth = (h: Helpers, usd: number) => h.t('perMonth', { price: h.fmt.money(usd) });
const perSeat = (h: Helpers, usd: number) => h.t('perSeatMonth', { price: h.fmt.money(usd) });
const cents = (h: Helpers, value: number) => h.t('perRequest', { value: h.fmt.number(value) });

/* ── subscription rows ─────────────────────────────────────────────────────── */

const PLAN_ROWS: RowSpec[] = [
  {
    id: 'entry',
    us: (h) => {
      const pro = h.contract && planOf(h.contract, 'pro');
      if (!pro) return MISSING;
      const yearly = pro.prices.yearlyCents > 0
        ? { note: h.t('yearlyEquivalent', { price: h.fmt.money(pro.prices.yearlyCents / 1200) }) }
        : {};
      return cell(perMonth(h, pro.prices.monthlyCents / 100), yearly);
    },
    them: ({ row }, h) => row.entryMonthlyUsd === undefined
      ? MISSING
      : cell(perMonth(h, row.entryMonthlyUsd), row.entryYearlyMonthlyUsd === undefined ? {} : { note: h.t('yearlyEquivalent', { price: h.fmt.money(row.entryYearlyMonthlyUsd) }) }),
  },
  {
    id: 'teamSeat',
    us: (h) => {
      const teams = h.contract && planOf(h.contract, 'teams');
      if (!teams) return MISSING;
      const price = teams.prices.monthlyCents / 100;
      return cell(teams.prices.perSeat ? perSeat(h, price) : perMonth(h, price));
    },
    them: ({ row }, h) => (row.teamSeatMonthlyUsd === undefined ? MISSING : cell(perSeat(h, row.teamSeatMonthlyUsd))),
  },
  {
    id: 'teamMinimum',
    us: (h) => {
      const teams = h.contract && planOf(h.contract, 'teams');
      return teams ? cell(h.t('seats', { count: teams.prices.minimumSeats })) : MISSING;
    },
    them: ({ row }, h) => (row.teamMinimum === undefined ? MISSING : cell(h.t('seats', { count: row.teamMinimum }))),
  },
  {
    id: 'included',
    us: (h) => {
      const credits = limitOf(h.contract ? planOf(h.contract, 'pro') : undefined, 'aiCreditsMonthlyPerSeat')?.value;
      return typeof credits === 'number' && credits > 0 ? cell(h.t('creditsIncluded', { count: h.fmt.number(credits) })) : MISSING;
    },
    them: ({ row }, h) => cell(h.t(`meteredIn.${row.unit}`), row.includedNote ? { note: row.includedNote } : {}),
  },
  {
    id: 'metering',
    us: (h) => (h.contract ? cell(h.t('meteringBuilderforce')) : MISSING),
    them: ({ row }, h) => cell(h.t(`metering.${row.unit}`)),
  },
  {
    id: 'cheapDefault',
    us: (h) => {
      const auto = limitOf(h.contract ? planOf(h.contract, 'pro') : undefined, 'autoRequestsPer5Hours')?.value;
      return typeof auto === 'number' && auto !== 0 ? cell(h.t('cheapDefault', { count: auto < 0 ? h.t('unlimited') : h.fmt.number(auto) })) : MISSING;
    },
    // No vendor's default-model behaviour was researched, so no vendor cell is invented.
    them: () => MISSING,
  },
];

/* ── gateway rows ──────────────────────────────────────────────────────────── */

const markupCell = (row: CompetitorPricingRow, h: Helpers): PriceCell =>
  row.markupPercent === 0 ? cell(h.t('noFee')) : cell(h.fmt.percent(row.markupPercent ?? 0));

const GATEWAY_ROWS: RowSpec[] = [
  {
    id: 'tokenMarkup',
    us: (h) => (h.card ? cell(h.fmt.percent(h.card.passThroughFeePct)) : MISSING),
    // A fee charged on something other than tokens leaves the token price at the provider's list price.
    them: ({ row }, h) => {
      if (row.markupPercent === undefined || !row.markupBasis) return MISSING;
      return row.markupBasis === 'tokens' ? markupCell(row, h) : cell(h.t('providerList'));
    },
  },
  {
    id: 'topUpFee',
    us: (h) => (h.card ? cell(h.t('minTopUp', { price: h.fmt.money(h.card.minimumTopUpCents / 100) })) : MISSING),
    them: ({ row }, h) => (row.markupBasis && row.markupBasis !== 'tokens' && row.markupPercent !== undefined
      ? cell(h.fmt.percent(row.markupPercent), { note: h.t(`markupBasis.${row.markupBasis}`) })
      : MISSING),
  },
  {
    id: 'byokFee',
    us: (h) => {
      if (!h.card) return MISSING;
      const paid = h.card.byo.paidRequestFeeCents;
      return cell(h.t('byokFee', {
        free: cents(h, h.card.byo.freeRequestFeeCents),
        paid: paid === 0 ? h.t('noFee') : cents(h, paid),
      }));
    },
    them: () => MISSING,
  },
  {
    id: 'routingFee',
    us: (h) => (h.card
      ? cell(cents(h, h.card.requestFeeCents), { note: h.t('savingsShare', { value: h.fmt.percent(h.card.savingsSharePct) }) })
      : MISSING),
    them: () => MISSING,
  },
  {
    id: 'freeAllowance',
    // Builderforce gives no free credit; its free models charge no tokens, only the request fee.
    us: (h) => (h.card
      ? cell(h.t('noFreeCredit'), { note: h.t('freeModels', { fee: cents(h, h.card.requestFeeCents) }) })
      : MISSING),
    them: ({ row }, h) => {
      const free = row.freeAllowance;
      if (!free) return MISSING;
      const amount = free.basis === 'usd-month' ? h.fmt.money(free.amount) : h.fmt.number(free.amount);
      return cell(h.t(`freeAllowance.${free.basis}`, { amount }));
    },
  },
  {
    id: 'subscription',
    us: () => MISSING,
    them: ({ row }, h) => (row.entryMonthlyUsd === undefined ? MISSING : cell(perMonth(h, row.entryMonthlyUsd))),
  },
  {
    id: 'terms',
    us: () => MISSING,
    them: ({ row }) => (row.includedNote ? cell(row.includedNote) : MISSING),
  },
];

/** Attach the "checked {date}, source" footnote to a vendor cell that carries data. */
function withSource(value: PriceCell, row: CompetitorPricingRow, label: string, h: Helpers): PriceCell {
  if (value.missing) return value;
  return {
    ...value,
    source: {
      checked: h.t('checked', { date: h.fmt.date(row.observed) }),
      href: row.source,
      linkText: h.t('source'),
      linkLabel: h.t('sourceLabel', { vendor: label }),
    },
  };
}

/**
 * The table for a scope. Rows no column has data for are dropped, so a table
 * never shows a label with nothing under it; Builderforce's cells stay empty
 * (a dash) until its documents load, and are never replaced by a typed figure.
 */
export function buildPriceModel(input: PriceModelInput): PriceModel {
  const { scope, usLabel, contract, card, t, fmt } = input;
  const helpers: Helpers = { t, fmt, contract, card };
  const specs = scope.mode === 'gateway' ? GATEWAY_ROWS : PLAN_ROWS;
  const vendors = scope.columns.map((column) => ({ key: column.key, row: column.pricing, label: column.label }));

  const rows = specs
    .map<PriceRow>((spec) => ({
      id: spec.id,
      label: t(`row.${spec.id}`),
      cells: [
        spec.us(helpers),
        ...vendors.map((vendor) => withSource(spec.them({ row: vendor.row, label: vendor.label }, helpers), vendor.row, vendor.label, helpers)),
      ],
    }))
    .filter((row) => row.cells.some((c) => !c.missing));

  return {
    columns: [{ key: 'builderforce', label: usLabel, isUs: true }, ...vendors.map(({ key, label }) => ({ key, label, isUs: false }))],
    rows,
  };
}
