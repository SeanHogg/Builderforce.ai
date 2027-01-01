// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useTranslations } from 'next-intl';
import { useBoardRenames } from '@/components/navigation/useBoardRenames';
import { useRecentBoards } from '@/components/navigation/useRecentBoards';
import { useTypedName } from '@/components/navigation/useTypedName';
import { useCanvasPhase } from '../phase/CanvasPhaseContext';
import { CanvasPhasePath } from '../phase/CanvasPhasePath';
import { PhaseStepper } from '../phase/PhaseStepper';
import { useShownBoardName } from '../useShownBoardName';
import { useCanvasSessionFacts } from './canvasSessionContext';
import phaseStyles from '../styles/phase.module.css';
import styles from '../styles/sessionHeader.module.css';

/** The session's name, changed through the one rename every list of sessions uses. */
function SessionName({ sessionId, title }: { sessionId: string; title: string }) {
  const t = useTranslations('sessions');
  const { canEdit } = useCanvasSessionFacts();
  const field = useTypedName(sessionId, title, useBoardRenames(useRecentBoards(null)));
  return <label>
    {t('renameAria')}
    <input data-testid="session-details-name" readOnly={!canEdit} {...field} />
  </label>;
}

/** Session details, in the World's left panel (opened from the session's name in the header): its name, its phase, and what is next. */
export function SessionDetails() {
  const t = useTranslations('creationCanvas');
  const title = useShownBoardName();
  const { sessionId } = useCanvasSessionFacts();
  const phaseValue = useCanvasPhase();
  return <div className={styles.details} data-testid="session-details">
    <SessionName key={sessionId} sessionId={sessionId} title={title} />
    {phaseValue && <section>
      <h3>{t('sessionStage')}</h3>
      <div className={phaseStyles.phaseSheet} data-variant="sheet"><PhaseStepper variant="sheet" phase={phaseValue.phase} onPhaseChange={phaseValue.setPhase} /></div>
      <CanvasPhasePath />
    </section>}
  </div>;
}
