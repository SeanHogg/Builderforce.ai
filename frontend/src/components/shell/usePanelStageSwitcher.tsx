import type { ReactNode } from 'react';
import { asMethodStage } from '@/lib/methodology';
import type { NavGroup } from '@/lib/navGroups';
import { useStageSelect, type ReferenceChrome } from '@/lib/referenceChrome';
import { useFounderJourney } from '@/lib/useFounderJourney';
import { useStageNavigate } from '@/lib/useStageNavigate';
import { ActivePlace } from './ActivePlace';
import { StageHeaderSwitcher } from './StageHeaderSwitcher';

/**
 * The founder's-journey Idea/Make/Run/Measure switcher, on EVERY panel whose
 * destination sits in the arc — not just the dashboard's own hand-wired one.
 * A page opts in with `usePublishStageSelect` when it wants to own the click
 * (the dashboard swaps its inline tab set); every other destination gets this
 * default instead: the area of the open place. Account is not a step of the
 * method, so it draws no switcher rather than one with nothing highlighted.
 */
export function usePanelStageSwitcher(published: ReferenceChrome | null, group: NavGroup | undefined): ReactNode {
  const selectStage = useStageSelect();
  const journey = useFounderJourney();
  const selectFallbackStage = useStageNavigate();
  if (published?.stage) {
    return selectStage
      ? <StageHeaderSwitcher phoneOnly activeStage={published.stage} currentStage={published.currentStage} onSelect={selectStage} />
      : undefined;
  }
  if (!group || !asMethodStage(group.stage)) return undefined;
  return (
    <ActivePlace>
      {({ place }) => {
        const stage = asMethodStage(place?.stage ?? group.stage);
        return stage && <StageHeaderSwitcher phoneOnly activeStage={stage} currentStage={journey.stage} onSelect={selectFallbackStage} />;
      }}
    </ActivePlace>
  );
}
