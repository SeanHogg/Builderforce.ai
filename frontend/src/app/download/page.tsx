import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import JsonLd from '@/components/JsonLd';
import RelatedArticles from '@/components/blog/RelatedArticles';
import { DesktopDownload } from '@/components/desktop/DesktopDownload';
import DeveloperCliSection, { DEVELOPER_SECTION_ID } from '@/components/download/DeveloperCliSection';
import { CreationCtaSection } from '@/components/marketing/CreationCtaSection';
import MarketingFaq, { type MarketingFaqItem } from '@/components/marketing/MarketingFaq';
import styles from '@/components/openSource/openSource.module.css';
import { DOWNLOAD_PAGE_PATH } from '@/lib/desktop/downloadPage';
import { DOWNLOAD_FAQ_KEY, downloadPageSchema } from '@/lib/downloadSchema';
import { catalogPageMetadata } from '@/lib/seo';

/**
 * `/download` — the one place that says how to get bfi, our local-model engine.
 *
 * First path, for everyone: BuilderForce Desktop, through THE download button
 * (`DesktopDownload`, which reads `/api/spawn/downloads` and carries the first-run hints).
 * Second path, for developers: the standalone `bfi` command line (`DeveloperCliSection`).
 * Then the FAQ (THE `MarketingFaq`, also emitted as FAQPage JSON-LD from the same key),
 * the related posts and the closing ask. Every word is the `download` catalog; every
 * style is the `/open-source` sheet, so there is no page stylesheet of its own.
 */
export async function generateMetadata(): Promise<Metadata> {
  return catalogPageMetadata('download.seo', DOWNLOAD_PAGE_PATH, { ogTitle: 'ogTitle' });
}

interface AppPoint {
  title: string;
  desc: string;
}

/** The posts behind this page. `RelatedArticles` skips any slug not in the blog index. */
const RELATED_POSTS = ['synapse-runs-models-itself', 'your-private-evermind-on-your-machine'];

export default async function DownloadPage() {
  const root = await getTranslations();
  const t = await getTranslations('download');
  const points = (t.raw('app.points') as AppPoint[] | undefined) ?? [];
  const faq = (root.raw(DOWNLOAD_FAQ_KEY) as MarketingFaqItem[] | undefined) ?? [];

  return (
    <main className={styles.page}>
      <JsonLd data={downloadPageSchema(root)} />
      <header className={styles.hero}>
        <p className={styles.eyebrow}>{t('hero.eyebrow')}</p>
        <h1 className={styles.title}>{t('hero.title')}</h1>
        <p className={styles.lede}>{t('hero.subtitle')}</p>
        <DesktopDownload variant="hero" centered />
        <p className={styles.heroSummary}>
          <a className={styles.textLink} href={`#${DEVELOPER_SECTION_ID}`}>{t('hero.developersLink')}</a>
        </p>
      </header>

      <section className={styles.band} aria-labelledby="dl-app">
        <h2 id="dl-app" className={styles.sectionTitle}>{t('app.title')}</h2>
        <p className={styles.body}>{t('app.intro')}</p>
        {/* Until the first installer built under the new name ships, the file people get still says Synapse. */}
        <p className={styles.note}>{t('app.formerly')}</p>
        <div className={styles.grid}>
          {points.map((point) => (
            <div key={point.title} className={styles.tile}>
              <h3 className={styles.tileTitle}>{point.title}</h3>
              <p className={styles.tileText}>{point.desc}</p>
            </div>
          ))}
        </div>
        <p className={styles.note}>{t('app.accountNote')}</p>
      </section>

      <DeveloperCliSection />

      <section className={styles.band} aria-labelledby="dl-faq">
        <h2 id="dl-faq" className={styles.sectionTitle}>{t('faq.title')}</h2>
        <MarketingFaq items={faq} />
      </section>

      <RelatedArticles slugs={RELATED_POSTS} />

      <CreationCtaSection />
    </main>
  );
}
