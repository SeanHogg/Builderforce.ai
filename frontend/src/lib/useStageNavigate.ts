import { useCallback, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useOptionalAuth } from './AuthContext';
import { hrefReachable, useNavPlaces } from './destinations/useNavPlaces';
import type { Stage } from './navGroups';
import { stageTarget } from './navPlaces';

/**
 * Pick an area (Idea / Make / Run / Measure / Reach) -> land on its first place
 * this visitor can open. The ONE owner of that rule: the top bar's town and the shell
 * panel's fallback switcher both call it, and it reads the places the rail lists,
 * so none of them can disagree on where an area leads.
 */
export function useStageNavigate(): (stage: Stage) => void {
  const router = useRouter();
  const { places } = useNavPlaces();
  const isAuthenticated = useOptionalAuth()?.isAuthenticated === true;
  // Read through a ref so the callback identity never changes with these
  // (a consumer's memo/effect deps must not churn on a router object's identity).
  const latest = useRef({ router, places, isAuthenticated });
  useEffect(() => { latest.current = { router, places, isAuthenticated }; });
  return useCallback((stage: Stage) => {
    const now = latest.current;
    const target = stageTarget(now.places, stage, (href) => hrefReachable(href, now.isAuthenticated));
    if (target) now.router.push(target.href);
  }, []);
}
