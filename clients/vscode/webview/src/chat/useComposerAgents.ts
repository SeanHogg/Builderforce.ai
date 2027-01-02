/**
 * The `/` menu's Agents tab, as the editor fills it: who is signed in, the agents installed on this machine, the saved
 * Agent Flow policy (posted back through `agentFlow.set` - the host writes the setting and re-pushes `init`, so the
 * composer's state always comes from `init.agentFlow`) and the coordinator, which is the chat's persona choice.
 */
import { useMemo } from 'react';
import { DEFAULT_AGENT_FLOW, type BrainPersonaChoice } from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsAgents, PromptOptionsSessionAgents } from '@seanhogg/builderforce-brain-ui';
import { post, type InitData } from '../bridge/vscodeBridge';

export function useComposerAgents(
  init: Pick<InitData, 'signedIn' | 'localAgents' | 'agentFlow'>,
  persona: BrainPersonaChoice,
  onPersona: (choice: BrainPersonaChoice) => void,
  /** Who has a job in the open session, and who can get one (`PageCommandPort`). */
  sessionAgents?: PromptOptionsSessionAgents,
): PromptOptionsAgents {
  const { signedIn, localAgents, agentFlow } = init;
  return useMemo<PromptOptionsAgents>(() => ({
    signedIn,
    onSignIn: () => post('signin'),
    installed: localAgents ?? [],
    flow: agentFlow ?? DEFAULT_AGENT_FLOW,
    onFlowChange: (policy) => post('agentFlow.set', { policy }),
    coordinator: { value: persona, onChange: onPersona },
    ...(sessionAgents ? { sessionAgents } : {}),
    onManage: () => post('localAgents.manage'),
    onRefresh: () => post('localAgents.refresh'),
  }), [signedIn, localAgents, agentFlow, persona, onPersona, sessionAgents]);
}
