import { getTranslations } from 'next-intl/server';
import { ReadablePage } from '@/components/ui/ReadablePage';
import CareerAiClient from '@/app/career/CareerAiClient';
import { routeTeaserMetadata } from '@/lib/routeTeaserMetadata';

/**
 * `/career` — the résumé workbench.
 *
 * A SERVER component: the heading and lede have no interactivity, so the route root stays
 * off the client-rooted-pages ratchet and only the workbench below it ships as client
 * code. What it shows is the signed-in person's own document (a guest sees the sample
 * workspace), but the URL is a named destination the sitemap submits, so its head is the
 * destination's — see `routeTeaserMetadata`.
 */
export async function generateMetadata() {
  return routeTeaserMetadata('/career');
}

export default async function CareerPage() {
  const t = await getTranslations('careerAi');
  return <ReadablePage title={t('title')} lede={t('lede')}><CareerAiClient /></ReadablePage>;
}
