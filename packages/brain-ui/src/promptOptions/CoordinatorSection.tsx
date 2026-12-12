/**
 * The Agents tab's COORDINATOR: BuilderForce (with its model list) or one of the installed agents. Picking an agent sets
 * the same `local-agent:<id>` persona value the run already routes, and hides the model list: the agent brings its own.
 * On the web there are no installed agents, so only the model list shows.
 */
import { useEffect, useRef } from 'react';
import {
  DEFAULT_PERSONA,
  localAgentIdOf,
  type LocalAgentOption,
  type ModelIdentityContext,
  type ViewerTier,
} from '@seanhogg/builderforce-brain-embedded';
import { LocalAgentGroup } from '../persona/LocalAgentGroup';
import { IconBolt, PickerItem } from '../picker/PickerShell';
import type { PromptOptionsInferenceMode } from '../inferenceMode/types';
import type { PromptOptionsAgents } from './agentsTypes';
import { fillTokens } from './agentFlowView';
import { ModelPane, type PromptOptionsModel } from './ModelPane';
import type { PromptOptionsLabels } from './types';

export interface CoordinatorSectionProps {
  labels: PromptOptionsLabels;
  agents?: PromptOptionsAgents;
  tier: ViewerTier;
  model?: PromptOptionsModel;
  identity: ModelIdentityContext;
  inUse: { name: string; detail: string } | null;
  inferenceMode?: PromptOptionsInferenceMode;
  /** A deep link asked for this section: scroll to it and focus it. */
  focusSection: boolean;
  focusFailover: boolean;
  /** The request was served (clears it). */
  onFocused: () => void;
  onPicked: () => void;
}

/** The installed agents plus the one this chat remembers when the host no longer lists it (uninstalled): it stays selected, shown unavailable. */
function withRemembered(installed: readonly LocalAgentOption[], pickedId: string | undefined): LocalAgentOption[] {
  if (pickedId === undefined || installed.some((agent) => agent.id === pickedId)) return [...installed];
  return [...installed, { id: pickedId, label: pickedId, available: false }];
}

export function CoordinatorSection({
  labels, agents, tier, model, identity, inUse, inferenceMode, focusSection, focusFailover, onFocused, onPicked,
}: CoordinatorSectionProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusSection) return;
    ref.current?.scrollIntoView?.({ block: 'nearest' });
    ref.current?.focus();
    onFocused();
  }, [focusSection, onFocused]);

  const coordinator = agents?.coordinator;
  const pickedId = localAgentIdOf(coordinator?.value);
  const listed = withRemembered(agents?.installed ?? [], pickedId);
  const picked = pickedId !== undefined ? listed.find((agent) => agent.id === pickedId) : undefined;


  return (
    <div ref={ref} tabIndex={-1} className="bf-agents__section" data-section="coordinator" aria-label={labels.agentsCoordinator}>
      <div className="bf-pmenu__group">{labels.agentsCoordinator}</div>
      {coordinator && listed.length > 0 && (
        <>
          <PickerItem
            icon={<IconBolt />}
            label={labels.agentsBuilderForce}
            active={pickedId === undefined}
            onClick={() => { if (pickedId !== undefined) coordinator.onChange(DEFAULT_PERSONA); }}
          />
          <LocalAgentGroup
            agents={listed}
            value={coordinator.value}
            labels={{
              localAgents: labels.agentsOrAgent,
              localAgentsManage: labels.agentsManage,
              localAgentsRefresh: labels.agentsRefresh,
              localAgentUnavailable: labels.agentsUnavailable,
            }}
            onPick={coordinator.onChange}
            onManage={agents?.onManage}
            onRefresh={agents?.onRefresh}
          />
          <div className="bf-pmenu__sep" />
        </>
      )}
      {picked ? (
        <div className="bf-pmenu__info">
          <span className="bf-pmenu__desc">{fillTokens(labels.agentsUsesOwnModel, { name: picked.label })}</span>
        </div>
      ) : model && (
        <ModelPane
          model={model}
          labels={labels}
          identity={identity}
          inUse={inUse}
          tier={tier}
          {...(inferenceMode ? { inferenceMode } : {})}
          focusFailover={focusFailover}
          onFailoverFocused={onFocused}
          onPicked={onPicked}
        />
      )}
    </div>
  );
}
