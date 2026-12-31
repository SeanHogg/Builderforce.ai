/**
 * Finishing the file imports a reload or a closed board interrupted: a pending card this page is not importing,
 * whose bytes this device kept, is read again by the same code a drop runs (`useCanvasCardImport`).
 *
 * Only for a person who can edit, and only for the board ON THE STAGE: a cached hidden board would take the main
 * thread from the one being looked at, so it resumes when it is shown. A resume is not a drop: it fills its card
 * and says what it read, and leaves the composer, Brain and the selection alone.
 */
import { useEffect, useRef } from 'react';
import { clearLeftoverImports, resumableImport } from '@/lib/canvasImportReceipt';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { trackActivity } from '@/lib/activity/tracker';
import { canvasSurface } from '@/lib/canvasHost';
import type { CreationFlowNode } from '../CreationNode';
import { clearPhaseWhenGivenUp, importPhase, type ImportPhase, setImportPhase, usePendingImports } from '../importActivity';
import { textValue } from '../bodies/shared';
import { useCanvasGraph, useCanvasNoticeWriters } from '../canvasBoardSlices';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useBoardClosedSignal } from './useBoardClosedSignal';
import type { ImportCard } from './useCanvasCardImport';
import { useLatestRef } from './useLatestRef';

/**
 * When to ask again for a card another tab holds, the last one from then on. Soon at first: after a reload the
 * holder may be the page that was just left, whose claim is about to go. Later it is a tab that may close.
 */
const RESUME_RETRY_DELAYS_MS = [250, 1_000, 5_000];
export const resumeRetryMs = (attempt: number): number => RESUME_RETRY_DELAYS_MS[Math.min(attempt, RESUME_RETRY_DELAYS_MS.length - 1)]!;

export function useInterruptedImports({ boardLoaded, importCard }: { boardLoaded: boolean; importCard: ImportCard }): void {
  const { nodes } = useCanvasGraph();
  const { setNotice } = useCanvasNoticeWriters();
  const { stageActive } = useCanvasHost();
  const { sessionId, canEdit } = useCanvasSessionFacts();
  const closedSignal = useBoardClosedSignal(sessionId);
  const latest = useLatestRef({ nodes, importCard, sessionId, setNotice });
  const activeRef = useRef(false);
  const runningRef = useRef(false);
  /** Something changed while a run was going: it looks at the board once more before it stops. */
  const againRef = useRef(false);
  const attemptRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The cards this device could not finish, by the phase they were asked in: asked again only once that has changed. */
  const unavailableRef = useRef(new Map<string, ImportPhase | undefined>());

  const active = boardLoaded && stageActive && canEdit;
  const pendingImports = usePendingImports(nodes);

  useEffect(() => {
    if (!active || !pendingImports) return undefined;
    activeRef.current = true;

    const resume = async (card: CreationFlowNode): Promise<'resumed' | 'busy' | 'unavailable'> => {
      // A card this page already finished (an undo brought the stub back) is asked for again, but is not "being read".
      const before = importPhase(card.id) === 'ended' ? 'ended' : undefined;
      const unavailable = (): 'unavailable' => {
        unavailableRef.current.set(card.id, before);
        if (importPhase(card.id) !== 'ended') setImportPhase(card.id, undefined);
        return 'unavailable';
      };
      try {
        const held = await resumableImport({ id: card.id, fileName: textValue(card.data.fileName, card.data.title), mimeType: textValue(card.data.mimeType) }, closedSignal());
        if (held.kind === 'unavailable') return unavailable();
        if (held.kind === 'busy') {
          if (!importPhase(card.id)) setImportPhase(card.id, 'elsewhere');
          return 'busy';
        }
        const { file, hold } = held;
        clearPhaseWhenGivenUp(card.id, hold.givenUp);
        const { objectKinds, notices } = await latest.current.importCard(file, card, hold.givenUp);
        hold.ended();
        if (hold.givenUp.aborted) return 'resumed';
        latest.current.setNotice(notices.join(' · '));
        trackActivity('creation_object_added', { sessionId: latest.current.sessionId, metadata: { clientSurface: canvasSurface(), objectKinds, source: 'import_resumed' } });
        return 'resumed';
      } catch (error) {
        reportLocalFirstFailure('canvasImport.resume', error);
        return unavailable();
      }
    };

    const isOpen = ({ id, data }: CreationFlowNode): boolean => data.importPending === true && importPhase(id) !== 'reading'
      && !(unavailableRef.current.has(id) && unavailableRef.current.get(id) === importPhase(id));
    const nextCard = (tried: ReadonlySet<string>): CreationFlowNode | undefined =>
      activeRef.current ? latest.current.nodes.find((node) => !tried.has(node.id) && isOpen(node)) : undefined;

    // One card at a time, like a drop. A run outlives the effect that started it (each finished card changes
    // `pendingImports`), so it reads the board through `latest` and the next effect joins it instead of starting another.
    const run = async (): Promise<void> => {
      againRef.current = true;
      if (runningRef.current) return;
      runningRef.current = true;
      let busy = false;
      while (againRef.current && activeRef.current) {
        againRef.current = false;
        busy = false;
        const tried = new Set<string>();
        for (let card = nextCard(tried); card; card = nextCard(tried)) {
          tried.add(card.id);
          if (await resume(card) === 'busy') busy = true;
        }
      }
      runningRef.current = false;
      if (!busy) attemptRef.current = 0;
      else if (activeRef.current) {
        timerRef.current = setTimeout(() => { void run(); }, resumeRetryMs(attemptRef.current));
        attemptRef.current += 1;
      }
    };
    void run();
    return () => {
      activeRef.current = false;
      clearTimeout(timerRef.current);
    };
  }, [active, closedSignal, latest, pendingImports]);

  // Leftovers go when a board is first shown: the receipts' own keys are read, never the whole store.
  useEffect(() => {
    if (!active) return;
    void clearLeftoverImports().catch((error: unknown) => reportLocalFirstFailure('canvasImport.sweep', error));
  }, [active]);
}
