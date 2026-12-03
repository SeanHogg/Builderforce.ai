import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { groupsForStage, NAV_GROUPS, type Stage } from './navGroups';

/**
 * Pick a stage of the arc (Idea / Make / Run / Measure / Reach) -> land on that
 * stage's first destination. The ONE owner of that rule: the top bar's arc and
 * the shell panel's fallback switcher both call it, so they cannot disagree on
 * where a stage leads.
 */
export function useStageNavigate(): (stage: Stage) => void {
  const router = useRouter();
  return useCallback((stage: Stage) => {
    const target = groupsForStage(NAV_GROUPS, stage)[0];
    if (target) router.push(target.href);
  }, [router]);
}
