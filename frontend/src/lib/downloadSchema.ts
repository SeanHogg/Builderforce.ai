/**
 * JSON-LD for `/download`: Synapse as a SoftwareApplication, the page's own FAQ as a
 * FAQPage (the list the reader sees, read from the same catalog key), and a breadcrumb.
 */

import { BRAND } from './content/brand';
import type { CopyReader } from './content/copy';
import { faqAt } from './content/faq';
import { DOWNLOAD_PAGE_PATH, BFI_REPO_URL } from './desktop/downloadPage';
import { breadcrumbs, faqSchema, homeCrumb, organization } from './structuredDataParts';

/** Catalog key of the FAQ `/download` renders and emits. */
export const DOWNLOAD_FAQ_KEY = 'download.faq.items';

export function downloadPageSchema(t: CopyReader) {
  const url = `${BRAND.url}${DOWNLOAD_PAGE_PATH}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization,
      {
        '@type': 'SoftwareApplication',
        name: 'BuilderForce Desktop',
        description: t('download.seo.description'),
        url,
        downloadUrl: url,
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'Windows, macOS, Linux',
        license: 'https://spdx.org/licenses/MIT.html',
        sameAs: BFI_REPO_URL,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        publisher: { '@id': `${BRAND.url}/#organization` },
      },
      faqSchema(faqAt(t, DOWNLOAD_FAQ_KEY)),
      breadcrumbs(homeCrumb(t), { name: t('download.hero.eyebrow'), url }),
    ],
  };
}
