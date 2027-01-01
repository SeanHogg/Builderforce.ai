/** The Agents tab's part about the open session: who has a job in it, and everyone else, a press from getting one. */
import { useId } from 'react';
import { Avatar } from '../ParticipantBadge';
import type { PromptOptionsSessionAgents, SessionAgentChoice } from './agentsTypes';

function Group({ title, agents, disabledReason, onPick }: {
  title: string;
  agents: readonly SessionAgentChoice[];
  disabledReason?: string | undefined;
  onPick?: ((ref: string) => void) | undefined;
}) {
  const reasonId = useId();
  if (agents.length === 0) return null;
  return (
    <div role="group" aria-label={title} aria-describedby={disabledReason ? reasonId : undefined}>
      <div className="bf-pmenu__group">{title}</div>
      {disabledReason && <p id={reasonId} className="bf-pmenu__empty">{disabledReason}</p>}
      {agents.map(({ ref, name, label, detail }) => (
        <button key={ref} type="button" className="bf-pmenu__item" disabled={!onPick || !!disabledReason} onClick={() => onPick?.(ref)}>
          <span className="bf-pmenu__ico" aria-hidden="true"><Avatar name={name} agentRef={ref} /></span>
          <span className="bf-pmenu__lbl">{label ?? name}</span>
          {detail && <span className="bf-pmenu__hint">{detail}</span>}
        </button>
      ))}
    </div>
  );
}

export function SessionAgentRows({ sessionAgents, close }: { sessionAgents: PromptOptionsSessionAgents; close: () => void }) {
  const { assignedTitle, assignTitle, assigned, others, unavailableReason, onOpen, onAssign } = sessionAgents;
  const closing = (run: (ref: string) => void) => (ref: string) => { close(); run(ref); };
  return (
    <>
      <Group title={assignedTitle} agents={assigned} onPick={onOpen && closing(onOpen)} />
      <Group title={assignTitle} agents={others} disabledReason={unavailableReason} onPick={closing(onAssign)} />
    </>
  );
}
