/**
 * What each agent is called in `/assign` and in the chat's agent menu: its name, or its name and what tells it apart when another
 * agent has the same one. A shared name by itself stands for nobody: it is answered with the names that do.
 */
import type { AgentArea } from '@builderforce/agent-world/identity';
import type { SessionAgentOption } from './sessionAgentRoster';

export interface AssignNames {
  /** Every agent, by what it is called here. */
  agents: readonly { called: string; option: SessionAgentOption }[];
  /** A name more than one agent has, and what each of them is called. */
  shared: ReadonlyMap<string, readonly string[]>;
}

/** Names are typed: capitals and spacing do not tell two of them apart. */
const key = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** What tells the agents of one name apart: their areas, else their roles, else both, else a number. */
function detailsOf(group: readonly SessionAgentOption[], areaName: (area: AgentArea) => string): string[] {
  const area = (option: SessionAgentOption) => (option.area ? areaName(option.area) : '');
  const role = (option: SessionAgentOption) => option.role?.trim() ?? '';
  const both = (option: SessionAgentOption) => [area(option), role(option)].filter(Boolean).join(', ');
  const tellsApart = (details: string[]) => details.every(Boolean) && new Set(details.map(key)).size === details.length;
  return [area, role, both].map((of) => group.map(of)).find(tellsApart)
    ?? group.map((option, index) => `${both(option)} ${index + 1}`.trim());
}

export function assignNames(options: readonly SessionAgentOption[], areaName: (area: AgentArea) => string): AssignNames {
  const groups = new Map<string, SessionAgentOption[]>();
  for (const option of options) {
    const group = groups.get(key(option.name));
    if (group) group.push(option);
    else groups.set(key(option.name), [option]);
  }
  const taken = new Set(groups.keys());
  const agents: { called: string; option: SessionAgentOption }[] = [];
  const shared = new Map<string, readonly string[]>();
  for (const found of groups.values()) {
    if (found.length === 1) {
      agents.push({ called: found[0]!.name.trim(), option: found[0]! });
      continue;
    }
    // By id, so a number stays with its agent whatever order the list came in.
    const group = [...found].sort((a, b) => a.ref.localeCompare(b.ref));
    const details = detailsOf(group, areaName);
    const named = group.map((option, index) => {
      const name = option.name.trim();
      let called = `${name} (${details[index]})`;
      for (let n = 2; taken.has(key(called)); n += 1) called = `${name} (${details[index]} ${n})`;
      taken.add(key(called));
      return { called, option };
    });
    agents.push(...named);
    shared.set(group[0]!.name.trim(), named.map(({ called }) => called));
  }
  return { agents, shared };
}
