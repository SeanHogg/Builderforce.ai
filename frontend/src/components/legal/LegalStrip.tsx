// No 'use client': rendered only inside `Sidebar.tsx`'s client boundary.
import { useTranslations } from 'next-intl';
import { useLegalDocs } from './useLegalDocs';
import { BRAND } from '@/lib/content/brand';
import { useCopyrightYear } from '@/lib/content/useCopyrightYear';

/**
 * Copyright and version: the words at the foot of the open menu. The documents, the API's version and what is new are behind
 * the "?" beside them (`HelpMenu`).
 */
export function LegalStrip({ className }: { className: string }) {
  const { appVersion } = useLegalDocs();
  const t = useTranslations('nav.help');
  const year = useCopyrightYear();

  return (
    <p className={className}>
      <span>{`© ${year} ${BRAND.name}`}</span>
      <span>{t('version', { version: appVersion ?? '…' })}</span>
    </p>
  );
}
