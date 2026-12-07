import { useSyncExternalStore } from 'react';
import { subscribeWorkforces, workforceFor, type LaunchedWorkforce } from '@/lib/workforce/browserWorkforces';

/** The workforce launched for a project in this tab — by a person or by an agent's `runtime.workforce_launch`. */
export function useLaunchedWorkforce(projectId: string | undefined): LaunchedWorkforce | undefined {
  return useSyncExternalStore(
    subscribeWorkforces,
    () => (projectId ? workforceFor(projectId) : undefined),
    () => undefined,
  );
}
