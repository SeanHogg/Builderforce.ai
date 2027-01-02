/** The Agents tab's own list: each agent with the face and the colour of its figure, its name, and under it what it does here. */
import { focusText, type AreaLead, type WorldAgent } from '@builderforce/agent-world/stage';
import { AgentHead } from '@builderforce/design-system/react';
import { laneColour } from './agentColours';

interface AgentRowsProps {
    agents: readonly WorldAgent[];
    leads: readonly AreaLead[] | undefined;
    selected: string | undefined;
    onSelect(id: string): void;
}

/** What is under a name: the area it leads, or its role where its name is another. */
function roleLine(agent: WorldAgent, leads: readonly AreaLead[] = []): string | undefined {
    const duty = leads.find((lead) => lead.is(agent.agentRef ?? agent.id))?.duty;
    return duty ?? (agent.name !== undefined && agent.name !== agent.role ? agent.role : undefined);
}

export function AgentRows({ agents, leads, selected, onSelect }: AgentRowsProps) {
    return <ul className="aw-rows aw-rows--agents">{agents.map((agent) => {
        const role = roleLine(agent, leads), doing = [agent.task, agent.tool, focusText(agent.focus)].filter(Boolean).join(' · ');
        return <li key={agent.id}>
            <AgentHead colour={laneColour(agent)} />
            <span className="aw-agentrow">
                <button type="button" className="aw-agentrow__name" aria-pressed={selected === agent.id} onClick={() => onSelect(agent.id)}>{agent.name ?? agent.role}</button>
                {role && <small>{role}</small>}
                {selected === agent.id && doing && <small>{doing}</small>}
            </span>
        </li>;
    })}</ul>;
}
