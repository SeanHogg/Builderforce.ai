import { memo } from 'react';
import { useTranslations } from 'next-intl';
import { languageDisplayName } from '@seanhogg/builderforce-brain-ui';
import type { ImportTranslationOffer, ImportTranslationStatus } from '../hooks/useCanvasImportTranslation';
import { useCanvasFocusSlice, useCanvasGraph, useCanvasPanelsSlice } from '../canvasBoardSlices';
import { useCanvasRoom } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useGroundOnStage } from './useGroundOnStage';
import styles from '../styles/stage.module.css';

/** A file is being dragged over the board from outside the browser. */
export const CanvasFileDropOverlay = memo(function CanvasFileDropOverlay({ active }: { active: boolean }) {
  const t = useTranslations('creationCanvas');
  const { canEdit } = useCanvasSessionFacts();
  if (!active) return null;
  return <div className={styles.fileDropOverlay} role="status" aria-live="polite">
          <div>
            <span aria-hidden>⇩</span>
            <strong>{canEdit ? t('dropFilesTitle') : t('roleCannotEdit')}</strong>
            {canEdit && <small>{t('dropFilesHint')}</small>}
          </div>
        </div>;
});

/** Notices for files arriving on the board: the drag overlay and the import-translation offer. */
export function CanvasIntakeNotices() {
  const { fileDragging } = useCanvasActionGroup('interaction');
  const { importTranslation } = useCanvasActionGroup('intake');
  return (
    <>
      <CanvasFileDropOverlay active={fileDragging} />
      <CanvasImportTranslateNotice offer={importTranslation.offer} status={importTranslation.status} locale={importTranslation.locale} onAccept={importTranslation.accept} onDismiss={importTranslation.dismiss} />
    </>
  );
}

/**
 * You are inside a section (`frameFocus`; null on the whole board), and here is the way out. A bar rather than a
 * dialog on purpose: the board is still the board, and every control that
 * worked a moment ago still works.
 */
export function CanvasFrameFocusBar() {
  const t = useTranslations('creationCanvas');
  const { frameFocus } = useCanvasFocusSlice();
  const { nodes } = useCanvasGraph();
  const { framedBoard } = useCanvasActionGroup('view');
  const { exitFrame } = useCanvasActionGroup('editing');
  if (!frameFocus) return null;
  return <div className={styles.frameFocusBar} role="status" data-testid="canvas-frame-focus">
          <b>{nodes.find((node) => node.id === frameFocus)?.data.title || t('frameSection.section')}</b>
          <span>{t('frameSection.holds', { count: framedBoard.memberIdsOf(frameFocus).length })}</span>
          <button type="button" onClick={exitFrame}>{t('frameSection.exit')}</button>
        </div>;
}

export function CanvasLoadingSkeleton() {
  const t = useTranslations('creationCanvas');
  const { loadingSession } = useCanvasRoom();
  if (!loadingSession) return null;
  return <div className={styles.canvasSkeleton} role="status" aria-live="polite"><span /><span /><span /><b>{t('loadingSession')}</b></div>;
}

/** More than this many objects on screen is a board that is slow to work on. */
const LARGE_SESSION_OBJECTS = 100;

/** How many objects there are — chrome about the objects, so it gates on them being on screen. */
export function CanvasLargeSessionNotice() {
  const t = useTranslations('creationCanvas');
  const { nodes } = useCanvasGraph();
  const { openObjectPicker } = useCanvasPanelsSlice();
  const onGround = useGroundOnStage();
  if (!onGround || nodes.length <= LARGE_SESSION_OBJECTS) return null;
  return <div className={styles.performanceNotice} role="status"><strong>{t('largeSession', { count: nodes.length })}</strong><span>{t('largeSessionHint')}</span><button type="button" onClick={openObjectPicker}>{t('frame')}</button></div>;
}

/**
 * "This file looks like Spanish · Translate to English" — the explicit step before an imported
 * document is translated into a new document beside it. The board's notice surface, so it sits
 * with the other board notices rather than over the prompt; the hook queues offers and this
 * shows the head of the queue.
 */
export const CanvasImportTranslateNotice = memo(function CanvasImportTranslateNotice({ offer, status, locale, onAccept, onDismiss }: {
  offer: ImportTranslationOffer | null;
  status: ImportTranslationStatus;
  locale: string;
  onAccept: () => void;
  onDismiss: () => void;
}) {
  const t = useTranslations('translation');
  if (!offer) return null;
  const working = status === 'working';
  return (
    <div className={`${styles.performanceNotice} ${styles.importNotice}`} role="status">
      <span style={status === 'failed' ? { color: 'var(--error-text)' } : undefined}>
        {status === 'failed' ? t('importFailed') : t('importDetected', { language: languageDisplayName(offer.from, locale) })}
      </span>
      <button type="button" disabled={working} onClick={onAccept}>
        {working ? t('translating') : t('importTranslateTo', { language: languageDisplayName(locale, locale) })}
      </button>
      <button type="button" disabled={working} onClick={onDismiss}>{t('importDismiss')}</button>
    </div>
  );
});
