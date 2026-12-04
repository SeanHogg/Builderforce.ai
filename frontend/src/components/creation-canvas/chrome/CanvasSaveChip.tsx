// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { useCanvasSessionFacts } from './canvasSessionContext';
import styles from '../styles/studioHeader.module.css';

/** Says that an unclaimed board lives only in this browser, and offers to keep it. */
export function CanvasSaveChip() {
  const t = useTranslations('creationCanvas');
  const tCommon = useTranslations('common');
  const { persistence, requireAccount } = useCanvasSessionFacts();
  if (persistence !== 'local') return null;
  return <span className={styles.saveChip} data-testid="canvas-save-chip">
    <Icon name="warning" size={13} />
    <span className={styles.pillText}>{t.rich('studioHeader.savedInBrowser', { b: (chunks) => <b>{chunks}</b> })}</span>
    <button type="button" className={styles.pill} onClick={() => requireAccount('save', t('gateSaveSessionTitle'), t('gateSaveBody'))}>
      {tCommon('keepYourWork')}
    </button>
  </span>;
}
