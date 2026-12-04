// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useTranslations } from 'next-intl';
import styles from '../styles/studioHeader.module.css';

/** The Brain panel's last row while the prompt floats over the board: where it went, and the way back. */
export function PromptFloatingNote({ onDock }: { onDock: () => void }) {
  const t = useTranslations('creationCanvas.promptPlacement');
  return <p className={styles.floatingNote} data-testid="canvas-prompt-floating-note">
    <span>{t('floatingNote')}</span>
    <button type="button" className={styles.pill} onClick={onDock}>{t('dockHere')}</button>
  </p>;
}
