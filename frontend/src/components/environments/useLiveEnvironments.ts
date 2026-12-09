import { useEffect, useMemo, useState } from 'react';
import { environmentRegistry, type EnvironmentRegistry } from '@/lib/runTarget/environmentRegistry';
import { summarizeEnvironment, type EnvironmentSummary } from '@/lib/environments/environmentSummary';

/**
 * Every live environment in this workspace, summarised for the list. Redraws when a run appears or leaves and
 * when any service inside one changes state (`registry.subscribe`), so the list follows the runtime without a reload.
 */
export function useLiveEnvironments(registry: EnvironmentRegistry = environmentRegistry): EnvironmentSummary[] {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const off = registry.subscribe(() => setVersion((current) => current + 1));
    // A run published between the first render and this subscription would otherwise be missed.
    setVersion((current) => current + 1);
    return off;
  }, [registry]);
  // `version` is the change signal: the registry's list is a read, not a value React can compare.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => registry.list().map(summarizeEnvironment), [registry, version]);
}
