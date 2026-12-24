import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { catalogPageMetadata } from '@/lib/seo';
import BlogPageClient from './BlogPageClient';

export async function generateMetadata(): Promise<Metadata> {
  return catalogPageMetadata('blog.seo', '/blog', {
    ogTitle: 'ogTitle', ogDescription: 'ogDescription', twitterDescription: 'twitterDescription',
  });
}

export default function BlogPage() {
  // BlogPageClient reads `?page=` via useSearchParams, which Next requires to sit
  // under a Suspense boundary.
  return (
    <Suspense>
      <BlogPageClient />
    </Suspense>
  );
}
