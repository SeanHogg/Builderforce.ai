'use client';

import { useTranslations } from 'next-intl';
import JsonLd from '@/components/JsonLd';
import type { CompetitorSeo } from '@/lib/content/compare';
import { offerInputFromContract } from '@/lib/pricingOffers';
import { competitorCompareSchema } from '@/lib/structured-data';
import { usePricingContract } from '@/lib/usePricingContract';

/**
 * A `/compare/{slug}` leaf's JSON-LD, with Builderforce's `Offer` rows read from
 * the public pricing contract (the same document the `/pricing` page's offers
 * come from). The server render carries the schema without offers; once the
 * contract has loaded the offers are added. A competitor's prices are never
 * emitted as structured data.
 */
export default function CompetitorCompareJsonLd({ seo }: { seo: CompetitorSeo }) {
  const t = useTranslations();
  const tierT = useTranslations('planBadge.tier');
  const { contract } = usePricingContract();
  const pricing = contract
    ? offerInputFromContract(contract, (tier) => tierT(tier), () => '/pricing')
    : undefined;
  return <JsonLd data={competitorCompareSchema(t, seo, pricing)} />;
}
