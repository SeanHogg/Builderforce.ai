'use client';

import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { BRAND } from '@/lib/content/brand';
import { useFormat } from '@/i18n/useFormat';
import { formatCalendarDate } from '@/lib/calendarDate';
import { buildPriceModel, type PriceTranslate } from '@/lib/comparePricing/priceModel';
import type { PriceScopeInput } from '@/lib/comparePricing/priceScope';
import { useComparePricing } from '@/lib/comparePricing/useComparePricing';
import ComparePriceTable from './ComparePriceTable';

/**
 * THE drop-in price comparison: Builderforce against the priced vendors of one
 * arena (`arena`), or against one or more of its vendors (`competitor`). A leaf page, an arena
 * tab, the `/pricing` "How we compare" strip and a blog post's `bf-price-table`
 * block all mount exactly this, with nothing between them to edit.
 *
 * Renders nothing when the scope has no researched price, so mounting it on an
 * arena without price data is safe. Builderforce's column is read live from the
 * public pricing documents (`useComparePricing`); competitor cells come from the
 * bundled, source-stamped `competitorPricing.json`.
 */
export default function ComparePricing({ arena, competitor }: PriceScopeInput) {
  const headingId = `cp-heading-${useId()}`;
  const t = useTranslations('compare.pricing');
  const fmt = useFormat();
  const locale = useLocale();
  const { scope, contract, card } = useComparePricing({ arena, competitor });
  if (!scope) return null;

  const translate: PriceTranslate = (key, values) => t(key as never, values as never);
  const model = buildPriceModel({
    scope,
    usLabel: BRAND.name,
    contract,
    card,
    t: translate,
    fmt: {
      money: (usd) => fmt.money(usd, 'USD'),
      number: (value) => fmt.number(value, { maximumFractionDigits: 4 }),
      percent: (pct) => fmt.number(pct / 100, { style: 'percent', maximumFractionDigits: 2 }),
      date: (iso) => formatCalendarDate(iso, locale),
    },
  });

  return (
    <ComparePriceTable
      headingId={headingId}
      heading={t(scope.mode === 'gateway' ? 'headingGateway' : 'heading')}
      featureHeader={t('featureHeader')}
      model={model}
      footnote={t('footnote')}
    />
  );
}
