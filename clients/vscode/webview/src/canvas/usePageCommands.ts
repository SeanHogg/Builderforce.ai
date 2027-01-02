import { useMemo } from 'react';
import { useComposerCommandContributions } from '@seanhogg/builderforce-brain-embedded';
import { useLatestRef } from '@/components/creation-canvas/hooks/useLatestRef';
import { useWebComposerCommandText } from '@/lib/brain/composerCommands/useWebComposerCommandText';
import { useWebComposerHost } from '@/lib/brain/composerCommands/useWebComposerHost';
import type { PageCommandPort } from '../chat/pageCommandPort';
import { eitherHost, pageAnswers, pageRegistry } from './pageCommands';

/** The page's commands beside the extension host's. A page command runs as on the web: in the page, its reply recorded as the chat's next row. */
export const usePageCommands: PageCommandPort['useCommands'] = (bridge, hostHelp, persistence) => {
  const { describe } = useWebComposerCommandText();
  const { agents, executors, unavailable, settling } = useComposerCommandContributions();
  const registry = useMemo(
    () => pageRegistry(hostHelp, { agents, executors, unavailable, settling }, describe),
    [hostHelp, agents, executors, unavailable, settling, describe],
  );
  // Nothing of the page's yet: the host's own list, as it gave it.
  const help = useMemo(() => (agents ? registry.help() : hostHelp), [agents, registry, hostHelp]);
  const page = useWebComposerHost({ registry, persistence });
  const latest = useLatestRef({ registry, hostHelp });
  const host = useMemo(() => eitherHost(bridge, page, (line) => pageAnswers(line, latest.current.registry, latest.current.hostHelp)), [bridge, page, latest]);
  return { host, help };
};
