// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { BoardActionButtons } from './CanvasTopBarActions';
import { CanvasSaveChip } from './CanvasSaveChip';
import { CanvasSyncIndicator } from './CanvasSyncStatus';
import { HeaderPeople } from './HeaderPeople';
import { useCanvasSessionFacts } from './canvasSessionContext';
import { useCanvasHandlers } from './useCanvasSessionActionHandlers';
import styles from '../styles/sessionHeader.module.css';

/** Whether the session is saved: a dot while all is well, and the words when it is not (`sessionHeader.module.css`). */
function SavedDot() {
  const { persistence, sessionId } = useCanvasSessionFacts();
  return persistence === 'local' ? <CanvasSaveChip /> : <CanvasSyncIndicator boardId={sessionId} />;
}

/**
 * The session's own parts of the World's ONE header (`WorldHeader`): saved, people, Share. The same on the page's header and where
 * the host's World draws the header itself. `saved` is off for a host that keeps the session itself.
 */
export function SessionHeaderParts({ saved = true }: { saved?: boolean }) {
  const { share } = useCanvasHandlers();
  return <>
    {saved && <span className={styles.saved} data-header-part="saved"><SavedDot /></span>}
    <span className={styles.part} data-header-part="people" data-tour="creation-collaborators"><HeaderPeople /></span>
    <span className={styles.part} data-header-part="share" data-testid="canvas-roster-invite"><BoardActionButtons share={share} /></span>
  </>;
}
