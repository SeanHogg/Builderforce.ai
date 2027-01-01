import { useMemo, type ComponentProps, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { WorldNotice } from '@builderforce/knowledge-graph-view';
import { BoardConflictsCard } from '@/components/canvas/BoardConflictsCard';
import { useBoardConflicts } from '@/components/canvas/useBoardConflicts';
import { useCanvasNoticeText, useCanvasNoticeWriters } from '../canvasBoardSlices';
import { useCanvasRoom } from '../canvasRuntimeContext';
import { createOptionalContext } from '../canvasSliceContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useHostWorldPorts } from '../hostWorld/hostWorldContext';
import { useBoardProblemWriters, useBoardProblems, type BoardProblem } from './boardProblems';

const NONE: readonly WorldNotice[] = [];
const [NoticesProvider, useNotices] = createOptionalContext<readonly WorldNotice[]>();
/** What the board has to tell the person, for the World it stands in. Empty away from a board. */
export const useBoardNotices = (): readonly WorldNotice[] => useNotices() ?? NONE;

/** The conflicts of the board, each with its two versions. Drawn only once the person asks for them. */
function ConflictReview(props: Pick<ComponentProps<typeof BoardConflictsCard>, 'conflicts' | 'resolve'>) {
  return <BoardConflictsCard {...props} members={useCanvasRoom().allMembers} />;
}

/**
 * Puts together what the board has to tell, once, for whoever draws its World: what could not be opened or saved, with its retry, the
 * edits that wait for a decision, the objects that cannot be shown. Where the World has the session's controls in its own header there
 * is no pill either, so what the pill would say stands here too.
 */
export function BoardNoticesProvider({ children }: { children: ReactNode }) {
  const t = useTranslations('creationCanvas');
  const { sessionId } = useCanvasSessionFacts();
  const { open, save, rejected } = useBoardProblems();
  const { rejected: setRejected } = useBoardProblemWriters();
  const { conflicts, resolve } = useBoardConflicts(sessionId, true);
  const { notice } = useCanvasNoticeText();
  const { setNotice } = useCanvasNoticeWriters();
  const inHostWorld = useHostWorldPorts() !== null;
  const notices = useMemo(() => {
    const dismiss = (run: () => void) => [{ id: 'dismiss', label: t('boardNotices.dismiss'), run }];
    const problem = (id: string, { text, retry }: BoardProblem): WorldNotice =>
      ({ id, tone: 'problem', text, actions: [{ id: 'retry', label: t('boardNotices.retry'), run: retry }] });
    const told: WorldNotice[] = [];
    if (open) told.push(problem('open', open));
    if (save) told.push(problem('save', save));
    if (conflicts.length) told.push({
      id: 'conflicts', tone: 'problem', text: t('conflicts.notice', { count: conflicts.length }), actions: [],
      review: { label: t('boardNotices.review'), body: <ConflictReview conflicts={conflicts} resolve={resolve} /> },
    });
    if (rejected) told.push({ id: 'rejected', tone: 'info', text: rejected, actions: dismiss(() => setRejected(null)) });
    const already = [...told.map(({ text }) => text), ...(conflicts.length ? [t('noticeConflictsHeld', { count: conflicts.length })] : [])];
    if (inHostWorld && notice && !already.includes(notice)) told.push({ id: 'outcome', tone: 'info', text: notice, actions: dismiss(() => setNotice('')) });
    return told.length ? told : NONE;
  }, [conflicts, inHostWorld, notice, open, rejected, resolve, save, setNotice, setRejected, t]);
  return <NoticesProvider value={notices}>{children}</NoticesProvider>;
}
