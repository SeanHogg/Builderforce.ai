import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { AGENT_WORLD_COPY_EN, type AgentWorldCopy } from '@builderforce/knowledge-graph-view';

/** Keep placeholders intact until the shell supplies its live counts and phase. */
export function useAgentWorldCopy(): AgentWorldCopy {
  const t = useTranslations('agentWorldShell');
  return useMemo(() => {
    const copy = { ...AGENT_WORLD_COPY_EN };
    for (const key of Object.keys(copy) as (keyof AgentWorldCopy)[]) {
      if (!t.has(key)) continue;
      const value: unknown = t.raw(key);
      if (typeof value === 'string') copy[key] = value;
    }
    return copy;
  }, [t]);
}
