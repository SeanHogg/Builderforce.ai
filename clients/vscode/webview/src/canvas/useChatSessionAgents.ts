/**
 * Giving an agent a job in the open session from the editor's chat (`/assign CMO`, "Assign CMO", the `/` menu's Agents tab): the
 * web's own (`useAssignIn`), in the board around the chat, or in the session the window is in where the chat stands beside it.
 *
 * Signed out or out of reach nothing is read: the command is listed with the reason, and only a sentence that names one of the
 * agents every workspace has is taken for it. Any other stays a message.
 */
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { BUILTIN_AGENT_AREAS } from '@builderforce/agent-world/identity';
import type { PromptOptionsSessionAgents } from '@seanhogg/builderforce-brain-ui';
import { useAssignIn, type AssignBoard } from '@/components/creation-canvas/agents/useSessionAssign';
import { useCanvasBoardBridge } from '@/components/creation-canvas/canvasBoardBridge';
import { post, type InitData } from '../bridge/vscodeBridge';
import { useTokenElsewhere, useTokenReady } from '../bridge/workspaceToken';
import { useOpenSession } from './useOpenSession';

const SEATS: readonly string[] = BUILTIN_AGENT_AREAS.flatMap(({ seat }) => (seat ? [seat] : []));
const NO_AGENTS: AssignBoard['agentNodes'] = [];
/** An agent's work is shown in the World's Agents tab. */
const openAgents = () => post('visualization.open', { kind: 'agents' });

export function useChatSessionAgents(init: Pick<InitData, 'signedIn' | 'tenantId'>, run: (line: string) => void): PromptOptionsSessionAgents | undefined {
  const t = useTranslations('sessionAgents');
  const board = useCanvasBoardBridge();
  const tokenReady = useTokenReady();
  const elsewhere = useTokenElsewhere(init.tenantId);
  const { signedIn } = init;
  const open = useOpenSession(board === null && signedIn, init.tenantId);
  const beside = useMemo((): AssignBoard => {
    const session = open !== null && typeof open === 'object' ? open : undefined;
    const reason = !signedIn || session?.durable === false ? t('draftSession')
      : open === 'asking' ? t('assign.loading')
        : open === null ? t('assign.noSession')
          : open === 'unreachable' || !tokenReady || elsewhere ? t('assign.unreachable')
            : undefined;
    return {
      sessionId: session?.id ?? '', title: session?.title ?? '', persistence: 'server', awaitingServer: null, agentNodes: NO_AGENTS, edits: {},
      openWorldAgent: openAgents, knownNames: SEATS,
      ...(reason === undefined ? {} : { unavailable: { reason, ...(signedIn && open === 'asking' ? { settling: true as const } : {}) } }),
    };
  }, [signedIn, open, tokenReady, elsewhere, t]);
  return useAssignIn(board ?? beside, run);
}
