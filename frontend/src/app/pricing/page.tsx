import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { catalogPageMetadata } from '@/lib/seo';
import PricingPageClient from './PricingPageClient';

export async function generateMetadata(): Promise<Metadata> {
  return catalogPageMetadata('pricing.seo', '/pricing', {
    ogTitle: 'ogTitle', ogDescription: 'ogDescription', twitterTitle: 'twitterTitle', twitterDescription: 'twitterDescription',
  });
}

export default function PricingPage() {
  return <PricingPageClient />;
}
