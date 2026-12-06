// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { useCanvasSessionFacts } from './canvasSessionContext';
import styles from '../styles/studioHeader.module.css';

/** Says that an unclaimed board lives only in this browser, until it is claimed. */
export function CanvasSaveChip() {
  const t = useTranslations('creationCanvas');
  const { persistence } = useCanvasSessionFacts();
  if (persistence !== 'local') return null;
  return <span className={styles.saveChip} data-testid="canvas-save-chip">
    <Icon name="warning" size={13} />
    <span className={styles.pillText}>{t.rich('studioHeader.savedInBrowser', { b: (chunks) => <b>{chunks}</b> })}</span>
  </span>;
}
