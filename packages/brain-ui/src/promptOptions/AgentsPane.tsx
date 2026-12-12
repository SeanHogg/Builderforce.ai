/**
 * The `/` menu's AGENTS tab - who works, how, and on which model - in one pane, in this order:
 *   Flow (Auto Flow | Manual) · Mode (Chat | Work, auto-approve, memory) · Coordinator (BuilderForce + its model list, or an
 *   installed agent) · Roles (Work mode) · Installed agents (which may take part).
 *
 * The viewer's account state (`useViewerTier`) is read HERE, once, and decides what each part offers; no part is
 * handed a `canPin`-style flag. It replaces the separate Mode and Model tabs and holds no state of its own beyond
 * what the menu already owns: the policy and the persona come in as props and go out through their handlers.
 */
import {
  normalizeAgentFlow,
  type AgentFlowPolicy,
  type ModelIdentityContext,
} from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsInferenceMode } from '../inferenceMode/types';
import type { PromptOptionsAgents } from './agentsTypes';
import { CoordinatorSection } from './CoordinatorSection';
import { FlowSwitch } from './FlowSwitch';
import { InstalledAgentsSection } from './InstalledAgentsSection';
import {
  ModePane,
  type PromptOptionsAutoMode,
  type PromptOptionsMemory,
  type PromptOptionsMode,
  type PromptOptionsSession,
} from './ModePane';
import type { ComposerMenuSection } from './PromptOptionsMenu';
import type { PromptOptionsModel } from './ModelPane';
import { RolesSection } from './RolesSection';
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
  labels, agents, mode, memory, autoMode, session, model, identity, inUse, inferenceMode, focusSection, onSectionFocused, close,
}: AgentsPaneProps) {
  const tier = useViewerTier(agents?.signedIn ?? true, identity);
  const installed = agents?.installed ?? [];
  const items = useMemo(() => (model ? buildModelItems(model.options, labels, identity) : []), [model, labels, identity]);
  const policy = agents?.flow;
  const onFlowChange = agents?.onFlowChange;
  const flowWired = !!policy && !!onFlowChange;
  const commit = (next: AgentFlowPolicy) => onFlowChange?.(normalizeAgentFlow(next));
  const byoIds = useMemo(() => byoModelIds(items), [items]);
  const plan = useMemo(() => (policy ? planAgentFlow(installed, policy, tier, byoIds) : null), [policy, installed, tier, byoIds]);

  const chat = mode?.value === 'chat';
  // Memory needs an account; signed out the row shows, inert, and says so.
  const signedOutMemory = memory && tier === 'signedOut' ? { ...memory, unavailableReason: labels.agentsNeedsAccount } : memory;
  const hasMode = !!(mode || memory || autoMode || session);

  return (
    <>
      {tier === 'signedOut' && (
        <div className="bf-agents__banner" role="note">
          <span>{labels.agentsNotSignedIn}</span>
          {agents?.onSignIn && (
            <button type="button" className="bf-agents__action" onClick={() => { close(); agents?.onSignIn?.(); }}>
              {labels.agentsSignIn}
            </button>
          )}
        </div>
      )}

      {flowWired && (
        <FlowSwitch mode={policy.mode} labels={labels} onChange={(next) => commit({ ...policy, mode: next })} />
      )}

      {hasMode && (
        <>
          {flowWired && <div className="bf-pmenu__sep" />}
          <div className="bf-pmenu__group">{labels.mode}</div>
          <ModePane
            labels={labels}
            mode={mode}
            memory={signedOutMemory}
            autoMode={autoMode}
            // Consolidate and Fork act on a chat's conversation: shown in Chat mode (and wherever no mode is wired).
            session={mode && !chat ? undefined : session}
            close={close}
            closeOnModePick={false}
          />
        </>
      )}

      {(model || agents?.coordinator) && (
        <>
          <div className="bf-pmenu__sep" />
          <CoordinatorSection
            labels={labels}
            agents={agents}
            tier={tier}
            model={model}
            identity={identity}
            inUse={inUse}
            inferenceMode={inferenceMode}
            focusSection={focusSection === 'coordinator'}
            focusFailover={focusSection === 'failover'}
            onFocused={onSectionFocused}
            onPicked={close}
          />
        </>
      )}

      {flowWired && plan && (
        <>
          <div className="bf-pmenu__sep" />
          {chat ? (
            <div className="bf-pmenu__info"><span className="bf-pmenu__desc">{labels.agentsRolesChatNote}</span></div>
          ) : (
            <RolesSection labels={labels} policy={policy} plan={plan} installed={installed} items={items} identity={identity} tier={tier} commit={commit} />
          )}
          <div className="bf-pmenu__sep" />
          <InstalledAgentsSection labels={labels} installed={installed} policy={policy} commit={commit} />
        </>
      )}
    </>
  );
}
