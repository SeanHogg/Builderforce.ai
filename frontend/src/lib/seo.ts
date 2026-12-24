import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { BRAND } from './content/brand';

/**
 * One builder for per-page metadata so title/description/canonical/OG/Twitter
 * stay consistent across every route instead of each page hand-rolling (and
 * drifting on) its own `<head>`. Pass page-specific copy; canonical + og:url are
 * derived from the path. For richer entity pages, spread the result and add
 * extra fields (article `publishedTime`, `authors`, etc.).
 */
export interface PageSeo {
  title: string;
  description: string;
  /** Absolute-from-root path, e.g. "/product" or "/blog/my-post". */
  path: string;
  type?: 'website' | 'article';
  /** Override the OG/Twitter title when the social headline should differ. */
  ogTitle?: string;
  ogDescription?: string;
  twitterTitle?: string;
  twitterDescription?: string;
}

/**
 * One shared social-card image for every link preview. We deliberately serve the
 * STATIC branded PNG (`/og-image.png`) rather than a `next/og` ImageResponse route:
 * on the Cloudflare edge runtime the Satori/resvg WASM path returns an empty 0-byte
 * PNG, which makes iMessage/SMS/Slack fall back to a stale cached preview (the old
 * mascot). A real static asset always unfurls on-brand. `metadataBase` (set in the
 * root layout) resolves the relative path to an absolute URL.
 */
export const OG_IMAGE = {
  url: BRAND.ogImage,
  width: BRAND.ogImageWidth,
  height: BRAND.ogImageHeight,
  alt: BRAND.name,
} as const;

/** Which keys of a catalog namespace carry a page's head copy; each defaults to the `seo` block's names. */
export interface SeoKeys {
  title?: string;
  description?: string;
  /** The key of the social headline; absent means the social title is the page title. */
  ogTitle?: string;
  ogDescription?: string;
  twitterTitle?: string;
  twitterDescription?: string;
}

/**
 * A page's metadata read from its own catalog namespace (`<namespace>.<title|description|ogTitle>` unless `keys` names others)
 * — the body every marketing page's `generateMetadata` repeats. Server only.
 */
export async function catalogPageMetadata(namespace: string, path: string, keys: SeoKeys = {}): Promise<Metadata> {
  const t = await getTranslations(namespace);
  return pageMetadata({
    title: t(keys.title ?? 'title'),
    description: t(keys.description ?? 'description'),
    path,
    ogDescription: keys.ogDescription && t(keys.ogDescription),
    twitterTitle: keys.twitterTitle && t(keys.twitterTitle),
    twitterDescription: keys.twitterDescription && t(keys.twitterDescription),
    ...(keys.ogTitle ? { ogTitle: t(keys.ogTitle) } : {}),
  });
}

export function pageMetadata({ title, description, path, type = 'website', ogTitle, ogDescription, twitterTitle, twitterDescription }: PageSeo): Metadata {
  const url = `${BRAND.url}${path}`;
  const socialTitle = ogTitle ?? title;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title: socialTitle, description: ogDescription ?? description, url, type, images: [OG_IMAGE] },
    twitter: { title: twitterTitle ?? socialTitle, description: twitterDescription ?? description, images: [BRAND.ogImage] },
  };
}

export function canonicalMetadata(title: string, description: string, url: string): Metadata {
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url, type: 'website' } };
}
