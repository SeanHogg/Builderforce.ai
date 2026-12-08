import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { adminApi, type LegalDocVersion } from '@/lib/adminApi';
import { SlideOutPanel } from '@/components/SlideOutPanel';
import { LegalDocPreview } from '@/components/admin/LegalDocPreview';
import { useAdminData, useAdminFormat } from '@/components/admin/adminShared';
import { useErrorText } from '@/i18n/useErrorMessage';

const NO_VERSIONS: LegalDocVersion[] = [];

export interface LegalHistoryContext {
  docType: 'terms' | 'privacy';
}

interface LegalHistoryDrawerProps {
  context: LegalHistoryContext | null;
  onClose: () => void;
}

/**
 * Read-only version-history viewer for a legal document. Lists every publish +
 * amend (newest first) from `GET /admin/legal/history` and lets the reviewer
 * expand any entry to read its full document-scale content.
 */
export function LegalHistoryDrawer({ context, onClose }: LegalHistoryDrawerProps) {
  const { fmtDateTime } = useAdminFormat();
  const t = useTranslations('admin');
  const docType = context?.docType;
  const errorText = useErrorText();
  const { data, loading, error } = useAdminData<LegalDocVersion[]>(
    () => (docType ? adminApi.legalHistory(docType) : Promise.resolve([])),
    [docType],
    errorText,
  );
  const versions = data ?? NO_VERSIONS;
  const [expanded, setExpanded] = useState<number | null>(null);

  const label = context?.docType === 'privacy' ? t('legal.editor.privacyLabel') : t('legal.editor.termsLabel');

  // Each (re)load opens the newest entry; a fresh load starts with none open.
  useEffect(() => {
    setExpanded(versions.length ? versions[0].id : null);
  }, [versions]);


