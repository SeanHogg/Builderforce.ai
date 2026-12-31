import type { ReactNode } from 'react';
import type { AgentFlowMode, AgentFlowPolicy } from '@seanhogg/builderforce-brain-embedded';
import { activeFlow } from './agentFlowView';
import type { PromptOptionsAgents } from './agentsTypes';
import type { PromptOptionsMode } from './modeTypes';
import { Segment, type SegmentChoice } from './Segment';
import type { PromptOptionsLabels } from './types';

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="bf-agents__icon" title={label} aria-label={label} onClick={onClick}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
    </button>
  );
}

/** Over the agent list: its name, the host's agent actions, and Auto Flow | Manual where there is work to share. */
export function AgentsHeader({ labels, agents, mode, commit }: {
  labels: PromptOptionsLabels;
  agents?: PromptOptionsAgents;
  mode?: PromptOptionsMode;
  commit: (policy: AgentFlowPolicy) => void;
}) {
  const policy = activeFlow(agents, mode);
  const flows: SegmentChoice<AgentFlowMode>[] = [
    { value: 'auto', label: labels.agentsAutoFlow, hint: labels.agentsAutoHint },
    { value: 'manual', label: labels.agentsManual, hint: labels.agentsManualHint },
  ];
  return (
    <div className="bf-agents__head">
      <strong>{labels.agentsTab}</strong>
      {agents?.onRefresh && (
        <IconButton label={labels.agentsRefresh} onClick={agents.onRefresh}><path d="M13 8a5 5 0 1 1-1.5-3.6M13 2v3h-3" /></IconButton>
      )}
      {agents?.onManage && (
        <IconButton label={labels.agentsManage} onClick={agents.onManage}>
          <path d="M2 4.5h7M13 4.5h1M2 11.5h1M7 11.5h7" /><circle cx="11" cy="4.5" r="1.8" /><circle cx="5" cy="11.5" r="1.8" />
        </IconButton>
      )}
      {policy && (
        <Segment label={labels.agentsSwitchAria} value={policy.mode} choices={flows} onChange={(next) => commit({ ...policy, mode: next })} />
      )}
    </div>
  );
}
