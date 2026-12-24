import { getTranslations } from 'next-intl/server';
import { ReadablePage } from '@/components/ui/ReadablePage';
import ReferencesClient from '@/app/references/ReferencesClient';

/**
 * `/references` — a person's own reference list.
 *
 * A SERVER component: the heading and lede have no interactivity, so the route
 * root stays off the client-rooted-pages ratchet and only the list below it
 * ships as client code. Everything the list shows is the signed-in person's
 * private data, so there is no `metadata` export and nothing here for a crawler;
 * logged-out visitors get the route teaser from middleware.
 */
export default async function ReferencesPage() {
  const t = await getTranslations('references');
  return <ReadablePage title={t('title')} lede={t('lede')}><ReferencesClient /></ReadablePage>;
}
