import { getTranslations } from 'next-intl/server';
import CodeSnippet from '@/components/openSource/CodeSnippet';
import styles from '@/components/openSource/openSource.module.css';
import {
  BFI_CARGO_INSTALL,
  BFI_OLLAMA_BASE_URL,
  BFI_OPENAI_BASE_URL,
  BFI_QUICK_START,
  BFI_RELEASES_URL,
  BFI_REPO_URL,
  BFI_STATE_FILE,
} from '@/lib/desktop/downloadPage';

/** The anchor the hero's "For developers" link jumps to. */
export const DEVELOPER_SECTION_ID = 'developers';

/**
 * `/download`'s second path: the standalone `bfi` command line, for developers who want the
 * engine without the desktop app. Install (release binaries or Cargo), a three-line quick
 * start, and the two base URLs to point existing tools at.
 *
 * Code, URLs and paths are literal data from `lib/desktop/downloadPage.ts`; every sentence is
 * the `download.cli` catalog. The block styles are THE `/open-source` sheet and `CodeSnippet`,
 * so the CLI reads the same here as on `/open-source/builderforce-inference`.
 */
export default async function DeveloperCliSection() {
  const t = await getTranslations('download.cli');
  return (
    <section id={DEVELOPER_SECTION_ID} className={styles.band} aria-labelledby="dl-cli">
      <p className={styles.eyebrow}>{t('eyebrow')}</p>
      <h2 id="dl-cli" className={styles.sectionTitle}>{t('title')}</h2>
      <p className={styles.body}>{t('intro')}</p>

      <h3 className={styles.tileTitle}>{t('installTitle')}</h3>
      <p className={styles.body}>{t('installReleases')}</p>
      <div className={styles.ctaActions}>
        <a className={styles.btnPrimary} href={BFI_RELEASES_URL} target="_blank" rel="noopener noreferrer">
          {t('releasesLink')}
        </a>
        <a className={styles.btnSecondary} href={BFI_REPO_URL} target="_blank" rel="noopener noreferrer">
          {t('sourceLink')}
        </a>
      </div>
      <p className={styles.body}>{t('installCargo')}</p>
      <CodeSnippet label="sh" code={BFI_CARGO_INSTALL} />

      <h3 className={styles.tileTitle}>{t('quickStartTitle')}</h3>
      <p className={styles.body}>{t('quickStartNote')}</p>
      <CodeSnippet label="sh" code={BFI_QUICK_START} />

      <h3 className={styles.tileTitle}>{t('connectTitle')}</h3>
      <dl className={styles.facts}>
        <dt>{t('connectOpenAi')}</dt>
        <dd><code>{BFI_OPENAI_BASE_URL}</code></dd>
        <dt>{t('connectOllama')}</dt>
        <dd><code>{BFI_OLLAMA_BASE_URL}</code></dd>
      </dl>
      <p className={styles.note}>
        {t('portNote', { file: BFI_STATE_FILE })}
      </p>
    </section>
  );
}
