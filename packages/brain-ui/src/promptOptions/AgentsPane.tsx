/**
 * The `/` menu's AGENTS tab - who works, how, and on which model - in one pane, in this order:
 *   signed-out banner · Chat | Work · the agent list under its header (Auto Flow | Manual) · the open session's agents ·
 *   auto-approve, memory and, in Chat, the actions on the conversation.
 *
 * The viewer's account state, model list and flow plan (`useAgentsModel`) are computed ONCE by the menu and arrive as
 * one value; the account state decides what each part offers, and no part is handed a `canPin`-style flag. The policy and
 * the persona come in as props and go out through their handlers.
 */
import {
  normalizeAgentFlow,
  type AgentFlowPolicy,
  type ModelIdentityContext,
} from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsInferenceMode } from '../inferenceMode/types';
import { AgentList } from './AgentList';
import { isChatMode } from './agentFlowView';
import { AgentsHeader } from './AgentsHeader';
import type { PromptOptionsAgents } from './agentsTypes';
import type { PromptOptionsAutoMode, PromptOptionsMemory, PromptOptionsMode, PromptOptionsSession } from './modeTypes';
import type { PromptOptionsModel } from './ModelPane';
import type { ComposerMenuSection } from './PromptOptionsMenu';
import { Segment } from './Segment';
import { SessionAgentRows } from './SessionAgentRows';
import { SettingsRows } from './SettingsRows';
import type { PromptOptionsLabels } from './types';
import type { AgentsModel } from './useAgentsModel';

export interface AgentsPaneProps {
  labels: PromptOptionsLabels;
  agents?: PromptOptionsAgents;
  /** The account state, model list, BYO ids and flow plan - computed ONCE by the menu (`useAgentsModel`), shared with its chip. */
  agentsModel: AgentsModel;
  mode?: PromptOptionsMode;
  memory?: PromptOptionsMemory;
  autoMode?: PromptOptionsAutoMode;
  session?: PromptOptionsSession;
  model?: PromptOptionsModel;
  identity: ModelIdentityContext;
  inUse: { name: string; detail: string } | null;
  inferenceMode?: PromptOptionsInferenceMode;
  /** A deep link's target part of this tab; cleared through `onSectionFocused` once served. */
  focusSection?: ComposerMenuSection;
  onSectionFocused: () => void;
  close: () => void;
}

export function AgentsPane({
  labels, agents, agentsModel, mode, memory, autoMode, session, model, identity, inUse, inferenceMode, focusSection, onSectionFocused, close,
}: AgentsPaneProps) {
  const signedOut = agentsModel.tier === 'signedOut';
  const commit = (next: AgentFlowPolicy) => agents?.onFlowChange?.(normalizeAgentFlow(next));
  return (
    <>
      {signedOut && (
        <div className="bf-agents__banner" role="note">
          <span>{labels.agentsNotSignedIn}</span>
          {agents?.onSignIn && (
            <button type="button" className="bf-agents__action" onClick={() => { close(); agents.onSignIn?.(); }}>
              {labels.agentsSignIn}
            </button>
          )}
        </div>
      )}

      {/* A pick keeps the menu open: the list below depends on the mode. */}
      {mode && <Segment label={labels.mode} value={mode.value} choices={mode.choices} onChange={mode.onChange} />}

      {(model || agents) && (
        <>
          <AgentsHeader labels={labels} agents={agents} mode={mode} commit={commit} />
          <AgentList
            labels={labels}
            agents={agents}
            agentsModel={agentsModel}
            mode={mode}
            model={model}
            identity={identity}
            inUse={inUse}
            inferenceMode={inferenceMode}
            commit={commit}
            focusSection={focusSection}
            onSectionFocused={onSectionFocused}
            close={close}
          />
        </>
      )}
      {agents?.sessionAgents && <SessionAgentRows sessionAgents={agents.sessionAgents} close={close} />}

      <SettingsRows
        labels={labels}
        // Memory needs an account; signed out the row shows, inert, and says so.
        memory={memory && signedOut ? { ...memory, unavailableReason: labels.agentsNeedsAccount } : memory}
        autoMode={autoMode}
        // Consolidate and Fork act on a chat's conversation: shown in Chat mode (and wherever no mode is wired).
        session={mode && !isChatMode(mode) ? undefined : session}
        close={close}
      />
    </>
  );
}
