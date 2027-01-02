import { useSyncExternalStore } from 'react';
import { cardWorkforceFor, subscribeCardWorkforces } from '@/lib/workforce/cardWorkforce';
import type { LaunchedWorkforce } from '@/lib/workforce/tabWorkforces';

/** The workforce launched for a project (in its card's run, where a card asks) in this tab: by a person or by an agent's `runtime.workforce_launch`. */
export function useLaunchedWorkforce(projectId: string | undefined, siteId?: string): LaunchedWorkforce | undefined {
  return useSyncExternalStore(
    subscribeCardWorkforces,
    () => (projectId ? cardWorkforceFor(projectId, siteId) : undefined),
    () => undefined,
  );
}
