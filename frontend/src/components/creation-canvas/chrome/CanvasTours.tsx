import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { SectionTour, type SectionTourStep } from '@/components/onboarding/SectionTour';
import { CanvasWalkthrough } from '../CanvasWalkthrough';
import { GROUND_CONTROLS } from '../floatingPrompt';
import { useCanvasTurnSlice } from '../canvasBoardSlices';
import { useCanvasRoom, useCanvasTourRuntime } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasSessionFacts } from './canvasSessionContext';

/** What each of the six steps points at, in order. */
/** People and Share stand in the project menu where the header has no room for them (`worldHeader.css`): the button that opens it. */
const PROJECT_MENU = '[data-testid="project-menu"] button';

const TOUR_TARGETS = [
  '[data-tour="creation-brain-dock"]',
  '[data-tour="creation-object-palette"]',
  '[data-tour="creation-board"]',
  '[data-tour="creation-board"]',
  '[data-tour="creation-collaborators"]',
  '[data-tour="creation-share"]',
] as const;
/** From this step on, the targets are the header's. */
const IN_HEADER = TOUR_TARGETS.indexOf('[data-tour="creation-collaborators"]');

/**
 * TWO TOURS, TWO SUBJECTS. The section tour teaches the CANVAS — dock, palette,
 * Share — and is offered on somebody's first board. The walkthrough walks what the
 * board CONTAINS, and is offered once per board that has enough on it to get
 * lost in. Neither is a place the other's steps should have been added to:
 * "where is the palette" and "what are these twenty-four things" are asked by
 * different people at different moments.
 */
export function CanvasTours() {
  const t = useTranslations('creationCanvas');
  // `prepareTourStep` clears the chrome a step needs out of the way, or opens what it points at.
  const { sectionTour: tour, prepareTourStep: onStepChange } = useCanvasTourRuntime();
  const { walkthroughRef, walkthroughStops: stops, revealObject: onReveal } = useCanvasActionGroup('files');
  const { sessionId: boardId, persistence } = useCanvasSessionFacts();
  const { currentUserId } = useCanvasRoom();
  const { thinking: busy } = useCanvasTurnSlice();
  /** Whose "already seen" history applies — the signed-in user, a guest, or nobody yet. */
  const audienceId = currentUserId || (persistence === 'local' ? 'guest' : null);
  const tourSteps = useMemo<SectionTourStep[]>(() => TOUR_TARGETS.map((target, index) => ({
    title: t(`tourTitle${index + 1}` as 'tourTitle1'),
    body: t(`tourBody${index + 1}` as 'tourBody1'),
    target,
    ...(index >= IN_HEADER && { fallback: PROJECT_MENU }),
  })), [t]);
  return <>
      <CanvasWalkthrough
        ref={walkthroughRef}
        boardId={boardId}
        audienceId={audienceId}
        stops={stops}
        busy={busy}
        onReveal={onReveal}
      />
      <SectionTour
        phase={tour.phase}
        step={tour.step}
        steps={tourSteps}
        keepClearOf={GROUND_CONTROLS}
        label={t('tourLabel')}
        offerTitle={t('tourOfferTitle')}
        offerBody={t('tourOfferBody')}
        startLabel={t('tourStart')}
        cancelLabel={t('tourCancel')}
        closeLabel={t('tourClose')}
        backLabel={t('back')}
        nextLabel={t('next')}
        finishLabel={t('startCreating')}
        stepLabel={(current) => t('tourStep', { step: current })}
        onStart={tour.start}
        onCancel={tour.cancel}
        onNext={() => tour.next(tourSteps.length)}
        onBack={tour.back}
        onStepChange={onStepChange}
      />
  </>;
}
