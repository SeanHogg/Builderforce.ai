// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useStudioSyncStatus } from '@/lib/localFirst/useStudioSyncStatus';
import { BoardActionButtons } from './CanvasTopBarActions';
import { CanvasSaveChip } from './CanvasSaveChip';
import { CanvasSyncStatus } from './CanvasSyncStatus';
import { HeaderPeople } from './HeaderPeople';
import { useCanvasSessionFacts } from './canvasSessionContext';
import { useCanvasHandlers } from './useCanvasSessionActionHandlers';
import styles from '../styles/sessionHeader.module.css';

/** Where the work stands with the server; nothing at all, not an empty place, on a device that cannot keep the session. */
function Synced({ sessionId }: { sessionId: string }) {
  const status = useStudioSyncStatus(sessionId);
  return status && <span className={styles.saved} data-header-part="saved"><CanvasSyncStatus state={status.state} pending={status.pending} heldFor={status.heldFor} /></span>;
}

/** Whether the session is saved: the words, or in a narrower header a dot while all is well (`sessionHeader.module.css`). */
function Saved() {
  const { persistence, sessionId } = useCanvasSessionFacts();
  return persistence === 'local' ? <span className={styles.saved} data-header-part="saved"><CanvasSaveChip /></span> : <Synced sessionId={sessionId} />;
}

/**
 * The session's own parts of the World's ONE header (`WorldHeader`): saved and people, and Share after what needs you. The same on the page's header and where
 * the host's World draws the header itself. `saved` is off for a host that keeps the session itself.
 */
export function SessionHeaderParts({ saved = true }: { saved?: boolean }) {
  return <>
    {saved && <Saved />}
    <span className={styles.part} data-header-part="people" data-tour="creation-collaborators"><HeaderPeople /></span>
  </>;
}

export function SessionShare() {
  const { share } = useCanvasHandlers();
  return <span className={styles.part} data-header-part="share" data-testid="canvas-roster-invite"><BoardActionButtons share={share} /></span>;
}
