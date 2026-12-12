import { useSyncExternalStore } from 'react';
import type { RequestedGrants } from '@builderforce/agent-workforce';
import { launchedWorkforces, subscribeWorkforces } from '@/lib/workforce/browserWorkforces';

/**
 * The grants the session's app declares, for the schedule settings to show and the owner to pre-approve (WC-G020).
 *
 * Read from the workforce this tab has launched (its grant review's own `RequestedGrants`: the one reading of the manifest,
 * `requestedGrants`) — the settings never re-read a manifest. A caller that knows the session's grants passes them;
 * otherwise the tab's workforce is used when there is exactly ONE (several would be a guess about which board is meant).
 * Null: nothing declared is known here — the settings then say to Play the app first.
 */
export function useDeclaredGrants(given?: RequestedGrants | null): RequestedGrants | null {
  const sole = useSyncExternalStore(
    subscribeWorkforces,
    () => {
      const all = launchedWorkforces();
      return all.length === 1 ? all[0]!.grants?.grants ?? null : null;
    },
    () => null,
  );
  return given ?? sole;
}
