import { usePathname } from 'next/navigation';
import { StageHeaderSwitcher } from '@/components/shell/StageHeaderSwitcher';
import { asMethodStage } from '@/lib/methodology';
import { findActiveGroup } from '@/lib/navGroups';
import { useFounderJourney } from '@/lib/useFounderJourney';
import { useStageNavigate } from '@/lib/useStageNavigate';

/**
 * The Idea → Make → Run → Measure → Reach arc, drawn ONCE at any width: here in the
 * top bar above 640px, and by the slide-out panel's header (`StageHeaderSwitcher
 * phoneOnly`) at 640px and below, where this one is hidden.
 *
 * Which stage is highlighted is where the person IS (the current destination's
 * stage); the ring marks where the workspace's journey actually stands. Picking a
 * stage lands on that stage's first destination (`useStageNavigate`).
 */
export function TopBarArc() {
  const pathname = usePathname() || '';
  const journey = useFounderJourney();
  const navigate = useStageNavigate();
  const active = asMethodStage(findActiveGroup(pathname)?.stage) ?? journey.stage ?? 'idea';
  return <StageHeaderSwitcher compact activeStage={active} currentStage={journey.stage} onSelect={navigate} />;
}
