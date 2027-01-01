import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { CanvasBoardMenu } from '../chrome/CanvasBoardMenu';
import { CanvasInviteSheet } from '../chrome/CanvasInviteSheet';
import { StudioPersistence } from '../chrome/StudioHeaderActions';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useCanvasHandlers } from '../chrome/useCanvasSessionActionHandlers';
import chrome from '../styles/chrome.module.css';
import styles from './worldSessionControls.module.css';

const EDITS = [{ id: 'undo', label: 'undoCanvasChange' }, { id: 'redo', label: 'redoCanvasChange' }] as const;

/**
 * The session's own controls where the World has no page header above it: whether it is saved, undo and redo, inviting people, and the
 * session's menu with its history. They are the page header's own pieces (`CanvasHeaderRegion`), with the same handlers.
 */
export function WorldSessionControls() {
  const t = useTranslations('creationCanvas');
  const { canEdit } = useCanvasSessionFacts();
  const handlers = useCanvasHandlers();
  const { share } = handlers;
  return <div className={styles.controls} data-menus="down">
    <StudioPersistence />
    {canEdit && EDITS.map(({ id, label }) => <button key={id} type="button" className={chrome.sessionActionButton} aria-label={t(label)} title={t(label)}
      disabled={handlers[id].disabled} onClick={handlers[id].run}><Icon name={id} size={null} /></button>)}
    <button type="button" className={chrome.sessionActionButton} aria-haspopup="dialog" aria-expanded={share.active ?? false} aria-label={t('inviteCollaborators')} title={t('inviteCollaborators')}
      disabled={share.disabled} onClick={share.run}><Icon name="share-canvas" size={null} /></button>
    <CanvasBoardMenu />
    <CanvasInviteSheet />
  </div>;
}
