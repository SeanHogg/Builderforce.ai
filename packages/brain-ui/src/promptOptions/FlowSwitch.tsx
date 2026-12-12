import type { AgentFlowMode } from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsLabels } from './types';

/** The Flow section: Auto Flow | Manual, each with its one line. Presentational; the pane owns the policy. */
export function FlowSwitch({ mode, labels, onChange }: {
  mode: AgentFlowMode;
  labels: PromptOptionsLabels;
  onChange: (mode: AgentFlowMode) => void;
}) {
  const choices: { id: AgentFlowMode; name: string; hint: string }[] = [
    { id: 'auto', name: labels.agentsAutoFlow, hint: labels.agentsAutoHint },
    { id: 'manual', name: labels.agentsManual, hint: labels.agentsManualHint },
  ];
  return (
    <div role="radiogroup" aria-label={labels.agentsSwitchAria}>
      <div className="bf-pmenu__group" aria-hidden="true">{labels.agentsFlow}</div>
      <div className="bf-agents__seg">
        {choices.map((choice) => (
          <button
            key={choice.id}
            type="button"
            role="radio"
            aria-checked={choice.id === mode}
            className={`bf-agents__segBtn${choice.id === mode ? ' is-active' : ''}`}
            onClick={() => { if (choice.id !== mode) onChange(choice.id); }}
          >
            {choice.name}
          </button>
        ))}
      </div>
      <div className="bf-pmenu__info"><span className="bf-pmenu__desc">{choices.find((choice) => choice.id === mode)!.hint}</span></div>
    </div>
  );
}
