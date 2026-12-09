import { useTranslations } from 'next-intl';
import { AGENT_NEEDS_SETUP, AGENT_READY, resolveAgentStatus } from './agentStatus';

type StatusData = Parameters<typeof resolveAgentStatus>[0];

/**
 * The ONE place an object's status becomes display text: an agent's derived status is
 * localised, every other value (and any status this helper does not recognise) renders as-is.
 */
export function useAgentStatusLabel(): (data: StatusData) => string | undefined {
  const t = useTranslations('creationCanvas.agentStatus');
  return (data) => {
    const status = resolveAgentStatus(data);
    if (data.kind !== 'agent') return status;
    if (status === AGENT_NEEDS_SETUP) return t('needsSetup');
    if (status === AGENT_READY) return t('ready');
    return status;
  };
}
