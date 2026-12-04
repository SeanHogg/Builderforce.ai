import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { BRIEF_PATHS } from '@builderforce/ai-brief-contract';
import BriefLibrary from '@/components/aiBrief/BriefLibrary';
import { pageMetadata } from '@/lib/seo';

export const runtime = 'edge';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('aiBrief.seo');
  return pageMetadata({
    title: t('libraryTitle'),
    description: t('libraryDescription'),
    path: BRIEF_PATHS.library,
    ogTitle: t('libraryOgTitle'),
  });
}

export default function BriefLibraryPage() {
  // BriefLibrary reads `?q=&category=` via useSearchParams, which Next requires under Suspense.
  return (
    <Suspense>
      <BriefLibrary />
    </Suspense>
  );
}
