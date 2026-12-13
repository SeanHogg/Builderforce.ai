// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import styles from '../styles/chrome.module.css';

/**
 * Take this board to the surface that RUNS it. Its accessible name is "Run this canvas"
 * because a board can carry objects with run buttons of their own.
 */
export function CanvasRunButton({ onRun }: { onRun: () => void }) {
  const t = useTranslations('creationCanvas');
  return <button
    type="button"
    className={styles.runButton}
    data-testid="canvas-run"
    aria-label={t('runCanvasLabel')}
    title={t('runCanvasTitle')}
    onClick={onRun}
  ><Icon name="run" size={null} /><span>{t('runCanvas')}</span></button>;
}
