import { useEffect, useMemo, useState } from 'react';
import type { EnvironmentView, TopologyLayout } from '@seanhogg/builderforce-webcontainers-core/app/view';
import type { RunSession } from '@/lib/runTarget/runTarget';

export interface EnvironmentModel {
  view: EnvironmentView | undefined;
  topology: TopologyLayout | undefined;
}

/**
 * The session's environment projection and topology, re-read whenever the session reports a state change
 * (`onState`, fed by the runtime's events), so each service's state, restarts and last error stay live.
 * An invalid graph has no topology: the session answers `undefined` (and recorded why, once).
 */
export function useEnvironmentView(session: RunSession | null): EnvironmentModel {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!session) return;
    return session.onState(() => setVersion((current) => current + 1));
  }, [session]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => {
    if (!session) return { view: undefined, topology: undefined };
    return { view: session.environment?.(), topology: session.topology?.() };
  }, [session, version]);
}
