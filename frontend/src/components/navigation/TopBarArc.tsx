import { useTranslations } from 'next-intl';
import { ActivePlace } from '@/components/shell/ActivePlace';
import { StageHeaderSwitcher } from '@/components/shell/StageHeaderSwitcher';
import { asMethodStage } from '@/lib/methodology';
import { useFounderJourney } from '@/lib/useFounderJourney';
import { useStageNavigate } from '@/lib/useStageNavigate';

/**
 * The Idea → Make → Run → Measure → Reach arc, drawn ONCE at any width: here in the
 * top bar above 640px, and by the slide-out panel's header (`StageHeaderSwitcher
 * phoneOnly`) at 640px and below, where this one is hidden. The open place's name
 * follows it.
 *
 * Which stage is highlighted is where the person IS (the open place's area); the
 * ring marks where the workspace's journey actually stands. Picking a stage lands
 * on that area's first place (`useStageNavigate`).
 */
export function TopBarArc() {
  const t = useTranslations('nav');
  const journey = useFounderJourney();
  const navigate = useStageNavigate();
  return (
    <ActivePlace>
      {({ group, place }) => (
        <>
          <StageHeaderSwitcher
            compact
            activeStage={asMethodStage(place?.stage ?? group?.stage) ?? journey.stage ?? 'idea'}
            currentStage={journey.stage}
            onSelect={navigate}
          />
          {place && <span className="topbar-place">{t(place.labelKey)}</span>}
        </>
      )}
    </ActivePlace>
  );
}
