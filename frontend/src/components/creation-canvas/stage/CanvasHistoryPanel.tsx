import { useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/useFormat';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasBoardBridge } from '../canvasBoardBridge';
import { useAwaitingServerText, useLoadOnceHeld } from '../hooks/useAwaitingServer';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionPanelsSlice } from '../chrome/canvasSessionSlices';
import styles from '../styles/stage.module.css';

/**
 * ONE history panel over TWO stores. A saved board restores a server revision;
 * a local one restores a checkpoint held in this browser (`creationCheckpoints.ts`).
 * The verbs, the layout and the empty state are shared — only the row source
 * and the identifier differ, which is exactly as much as genuinely differs.
 */
export function CanvasHistoryPanel() {
  const t = useTranslations('creationCanvas');
  const fmt = useFormat();
  const { persistence, canEdit } = useCanvasSessionFacts();
  const { historyOpen: open, setHistoryOpen: setOpen, history, localCheckpoints, checkpointName, setCheckpointName } = useSessionPanelsSlice();
  const { createCheckpoint, openHistory, restoreRevision, restoreLocalCheckpoint } = useCanvasActionGroup('files');
  const awaitingText = useAwaitingServerText(useCanvasBoardBridge()?.awaitingServer);
  useLoadOnceHeld(open, awaitingText !== null, openHistory);
  if (!open) return null;
  return <aside className={styles.historyPanel}>
          <header>
            <div>
              <strong>{t('versionHistory')}</strong>
              <small>{persistence === 'server' ? t('versionHistoryHint') : t('versionHistoryLocalHint')}</small>
            </div>
            <button onClick={() => setOpen(false)} aria-label={t('closeHistory')}>×</button>
          </header>
          <form
            className={styles.checkpointForm}
            onSubmit={(event) => { event.preventDefault(); createCheckpoint(); }}
          >
            {/* `aria-label` rather than a visually-hidden <label>: this stylesheet has no
                sr-only utility, and inventing one for a single field is a second way to
                hide text that the next person has to discover. The placeholder is a
                HINT and is never the accessible name — a placeholder disappears the
                moment somebody types, which is precisely when they might ask what the
                field was for. */}
            <input
              aria-label={t('checkpointNameLabel')}
              value={checkpointName}
              onChange={(event) => setCheckpointName(event.target.value)}
              placeholder={t('checkpointNamePlaceholder')}
              maxLength={120}
              disabled={!canEdit}
            />
            <button type="submit" className={styles.primaryButton} disabled={!canEdit || awaitingText !== null || !checkpointName.trim()}>{t('nameCheckpoint')}</button>
          </form>
          <div>
            {awaitingText ? <p role="status">{awaitingText}</p> : persistence === 'server'
              ? (history.length
                ? history.map((snapshot) => <button key={snapshot.revision} onClick={() => restoreRevision(snapshot.revision)} disabled={!canEdit}>
                  <b>{snapshot.label || t('revisionLabel', { revision: snapshot.revision })}</b>
                  <span>{t('revisionMeta', { revision: snapshot.revision, at: fmt.dateTime(snapshot.createdAt) })}</span>
                </button>)
                : <p>{t('noRevisions')}</p>)
              : (localCheckpoints.length
                ? localCheckpoints.map((checkpoint) => <button key={checkpoint.id} onClick={() => restoreLocalCheckpoint(checkpoint.id)} disabled={!canEdit}>
                  <b>{checkpoint.label}</b>
                  <span>{t('checkpointMeta', { count: checkpoint.objectCount, at: fmt.dateTime(checkpoint.at) })}</span>
                </button>)
                : <p>{t('noCheckpoints')}</p>)}
          </div>
        </aside>;
}
