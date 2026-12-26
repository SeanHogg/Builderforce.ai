import { getTranslations } from 'next-intl/server';
import { CompliancePage, LegalSection } from '@/components/legal/CompliancePage';

/**
 * The two notice files the web app serves. The first is the repository's own, for the code ported from OpenClaw; the second
 * is written by every production build from what is in the browser bundle (`scripts/webNotices.mjs`).
 */
const files = [
  { href: '/THIRD_PARTY_PACKAGES.txt', key: 'packages' },
  { href: '/THIRD_PARTY_NOTICES.txt', key: 'ported' },
] as const;

export default async function Page() {
  const t = await getTranslations('legal');
  return (
    <CompliancePage title={t('titles.thirdParty')} updated={null} currentHref="/legal/third-party">
      <p>{t('thirdParty.intro')}</p>
      {files.map(({ href, key }) => (
        <LegalSection key={key} title={t(`thirdParty.${key}.title`)}>
          <p>{t(`thirdParty.${key}.body`)}</p>
          <p><a href={href}>{t(`thirdParty.${key}.link`)}</a></p>
        </LegalSection>
      ))}
    </CompliancePage>
  );
}
