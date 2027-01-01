import { useTranslations } from 'next-intl';
import { canvasPendingRemoval, CANVAS_PENDING_REMOVAL_FIELD } from '@builderforce/creation-canvas-contract';
import styles from './PendingRemovalNotice.module.css';

/** The patch that clears a pending removal (Keep): the field is dropped from the object's content. */
export const KEEP_PENDING_REMOVAL_PATCH = { [CANVAS_PENDING_REMOVAL_FIELD]: undefined } as const;

/**
 * An agent asked to remove this object and its workforce needs a person to approve (the server marks it `pendingRemoval`
 * instead of deleting). Names the agent, and offers Accept — the card's normal delete path — or Keep, which clears the mark.
 * A reader who cannot answer gets neither callback and sees only what is asked. Renders nothing for an object with no pending removal.
 */
export function PendingRemovalNotice({ id, data, onAccept, onKeep }: {
  id: string;
  data: { title?: string } & Record<string, unknown>;
  onAccept?: (id: string) => void;
  onKeep?: (id: string) => void;
}) {
  const t = useTranslations('creationCanvas.node');
  const pending = canvasPendingRemoval(data);
  if (!pending) return null;
  const title = String(data.title ?? '');
  return (
    <div className={`${styles.notice} nodrag`} role="group" aria-label={t('pendingRemoval', { name: pending.name })} data-testid={`canvas-node-pending-removal-${id}`}>
      <b className={styles.message}>{t('pendingRemoval', { name: pending.name })}</b>
      {onAccept && onKeep && <span className={styles.actions}>
        <button type="button" className={styles.accept} aria-label={t('pendingRemovalAcceptLabel', { title })} onClick={(event) => { event.stopPropagation(); onAccept(id); }}>{t('pendingRemovalAccept')}</button>
        <button type="button" className={styles.keep} aria-label={t('pendingRemovalKeepLabel', { title })} onClick={(event) => { event.stopPropagation(); onKeep(id); }}>{t('pendingRemovalKeep')}</button>
      </span>}
    </div>
  );
}
