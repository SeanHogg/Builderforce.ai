import {
  localAgentIdOf,
  localAgentPersonaChoice,
  type BrainPersonaChoice,
  type LocalAgentOption,
} from '@seanhogg/builderforce-brain-embedded';
import { Avatar } from '../ParticipantBadge';
import { PickerItem } from '../picker/PickerShell';

export interface LocalAgentGroupLabels {
  localAgents: string;
  localAgentsManage: string;
  localAgentsRefresh: string;
  localAgentUnavailable: string;
}

/** The local coding agents (Claude Code, Codex…) a host offers beside the Brain's own agents. */
export function LocalAgentGroup({ agents, value, labels, onPick, onManage, onRefresh }: {
  agents: readonly LocalAgentOption[];
  value: BrainPersonaChoice;
  labels: LocalAgentGroupLabels;
  onPick: (choice: BrainPersonaChoice) => void;
  onManage?: () => void;
  onRefresh?: () => void;
}) {
  const selected = localAgentIdOf(value);
  return (
    <>
      <div className="bf-pmenu__sep" />
      <div className="bf-pmenu__group">{labels.localAgents}</div>
      {agents.map((a) => (
        <PickerItem
          key={a.id}
          icon={<Avatar name={a.label} kind="agent" size={16} />}
          label={a.label}
          hint={a.available ? undefined : (a.detail ?? labels.localAgentUnavailable)}
          active={selected === a.id}
          disabled={!a.available}
          onClick={() => onPick(localAgentPersonaChoice(a.id))}
        />
      ))}
      {onRefresh && <PickerItem icon="" label={labels.localAgentsRefresh} onClick={onRefresh} />}
      {onManage && <PickerItem icon="" label={labels.localAgentsManage} onClick={onManage} />}
    </>
  );
}
