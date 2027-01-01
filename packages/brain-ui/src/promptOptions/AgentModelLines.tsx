/**
 * The model lines under the BuilderForce row: what it leads with and, in Manual, what each role it holds runs on. A line names
 * the model and opens the list in place, so it scrolls with the tab. One is open at a time.
 */
import { useEffect, useRef, useState } from 'react';
import type { ChatModelSelection, ModelIdentityContext } from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsInferenceMode } from '../inferenceMode/types';
import type { AgentModelLineView, AgentRoleName } from './agentRows';
import { FailoverControl } from './FailoverControl';
import { ByoAccountOrder } from './ByoAccountOrder';
import { ModelChoiceList } from './ModelChoiceList';
import { ModelPane, offeredFailover, type PromptOptionsModel } from './ModelPane';
import type { ComposerMenuSection } from './PromptOptionsMenu';
import type { PromptOptionsLabels } from './types';
import type { AgentsModel } from './useAgentsModel';

export interface AgentModelLinesProps {
  lines: readonly AgentModelLineView[];
  labels: PromptOptionsLabels;
  agentsModel: AgentsModel;
  model: PromptOptionsModel;
  identity: ModelIdentityContext;
  inferenceMode?: PromptOptionsInferenceMode;
  onRoleModel: (role: AgentRoleName, selection: ChatModelSelection) => void;
  /** A deep link into this part of the tab: opens the Model line, then focuses it or its failover control. */
  focusSection?: ComposerMenuSection;
  onSectionFocused: () => void;
  close: () => void;
}

export function AgentModelLines({
  lines, labels, agentsModel, model, identity, inferenceMode, onRoleModel, focusSection, onSectionFocused, close,
}: AgentModelLinesProps) {
  const [open, setOpen] = useState<AgentModelLineView['role'] | null>(null);
  // A line leaves with its role (or the mode, or the flow); it comes back closed.
  if (open && !lines.some((line) => line.role === open)) setOpen(null);
  const buttons = useRef<Partial<Record<AgentModelLineView['role'], HTMLButtonElement | null>>>({});
  const { tier, items } = agentsModel;
  const vendors = [...new Set(model.options.byo.map((m) => m.vendor).filter(Boolean))];
  const usesPool = lines.some((line) => line.activeKey === 'byo_pool');
  // The failover control takes the focus itself, once the opened list has drawn it.
  const failoverTakesFocus = focusSection === 'failover' && !!offeredFailover(model, identity, tier);
  useEffect(() => {
    if (!focusSection) return;
    setOpen('main');
    if (failoverTakesFocus) return;
    buttons.current.main?.scrollIntoView?.({ block: 'nearest' });
    buttons.current.main?.focus();
    onSectionFocused();
  }, [focusSection, failoverTakesFocus, onSectionFocused]);

  const pickRole = (role: AgentRoleName, selection: ChatModelSelection) => {
    onRoleModel(role, selection);
    setOpen(null);
    // The picked row goes away with the list; keep the keyboard where the person was.
    buttons.current[role]?.focus();
  };

  const listFor = ({ role, activeKey }: AgentModelLineView) => (role === 'main' ? (
    <ModelPane
      model={model}
      labels={labels}
      identity={identity}
      tier={tier}
      {...(inferenceMode ? { inferenceMode } : {})}
      focusFailover={failoverTakesFocus}
      onFailoverFocused={onSectionFocused}
      onPicked={close}
    />
  ) : (
    <ModelChoiceList
      items={items}
      tier={tier}
      identity={identity}
      identityPending={model.identityPending}
      labels={labels}
      activeKey={activeKey}
      onPick={(item) => pickRole(role, item.selection)}
    />
  ));

  return (
    <>
      {lines.map((line) => (
        <div key={line.role} className="bf-agents__line">
          <button
            type="button"
            ref={(el) => { buttons.current[line.role] = el; }}
            className="bf-agents__lineBtn"
            aria-expanded={open === line.role}
            title={line.detail}
            onClick={() => setOpen(open === line.role ? null : line.role)}
          >
            <span className="bf-agents__lineCaption">{line.caption}</span>
            <span className="bf-agents__lineName">{line.name}</span>
            <span className="bf-agents__caret" aria-hidden="true" />
          </button>
          {open === line.role && <div className="bf-agents__lineList">{listFor(line)}</div>}
        </div>
      ))}
      {model.failover && tier !== 'signedOut' && (usesPool || (!vendors.length && !!model.failover.settings.byoVendors?.length)) && (
        <>
          <ByoAccountOrder vendors={vendors} failover={model.failover} />
          {usesPool && (open !== 'main' || !offeredFailover(model, identity, tier)) && (
            <FailoverControl failover={model.failover} candidates={[]} />
          )}
        </>
      )}
    </>
  );
}
