import { setAgentAllowed, type AgentFlowPolicy, type LocalAgentOption } from '@seanhogg/builderforce-brain-embedded';
import { fillTokens } from './agentFlowView';
import type { PromptOptionsLabels } from './types';

/** The Agents tab's INSTALLED AGENTS: one may-take-part toggle per agent (Auto Flow's roster). VSIX only. */
export function InstalledAgentsSection({ labels, installed, policy, commit }: {
  labels: PromptOptionsLabels;
  installed: readonly LocalAgentOption[];
  policy: AgentFlowPolicy;
  commit: (policy: AgentFlowPolicy) => void;
}) {
  return (
    <>
      <div className="bf-pmenu__group">{labels.agentsInstalled}</div>
      {installed.length === 0 && <div className="bf-pmenu__info"><span className="bf-pmenu__desc">{labels.agentsNoAgents}</span></div>}
      {installed.map((agent) => {
        const allowed = !policy.disabled.includes(agent.id);
        return (
          <div key={agent.id} className={`bf-agents__agent${agent.available ? '' : ' is-off'}`}>
            <span className="bf-agents__dot" aria-hidden="true" />
            <span className="bf-pmenu__lbl">
              {agent.label}
              <span className="bf-pmenu__desc">{agent.available ? labels.agentsReady : (agent.detail ?? labels.agentsUnavailable)}</span>
            </span>
            <button
              type="button"
              role="checkbox"
              aria-checked={agent.available && allowed}
              aria-label={fillTokens(labels.agentsMayTakePart, { name: agent.label })}
              disabled={!agent.available}
              className={`bf-agents__toggle${agent.available && allowed ? ' is-on' : ''}`}
              onClick={() => commit(setAgentAllowed(policy, agent.id, !allowed))}
            />
          </div>
        );
      })}
    </>
  );
}
