/**
 * What each agent is called in `/assign` and in the chat's agent menu: its name, or its name and what tells it apart when another
 * agent has the same one. A shared name by itself stands for nobody: it is answered with the names that do.
 *
 * A command line stays in the chat's history, so what tells an agent apart is its own (area, role, a piece of its id), never its
 * place in the list: a place passes to somebody else when an agent comes or goes.
 */
import type { AgentArea } from '@builderforce/agent-world/identity';
import type { SessionAgentOption } from './sessionAgentRoster';

export interface AssignNames {
  /** Every agent, by what it is called here. */
  agents: readonly { called: string; option: SessionAgentOption }[];
  /** A name more than one agent has, and what each of them is called. */
  shared: ReadonlyMap<string, readonly string[]>;
  /** The numbered names a shared name once had ("Ada (2)"), and that name: who was meant is not known, so they stand for nobody. */
  numbered: ReadonlyMap<string, string>;
}

/** The numbers a line in the history may hold. */
const NUMBERED_TO = 9;
const ENDS_IN_NUMBER = /(?:^|\s)\d+$/;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Names are typed: capitals and spacing do not tell two of them apart. */
const key = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase();

type AreaName = (area: AgentArea) => string;
const joined = (...parts: string[]): string => parts.filter(Boolean).join(', ');

/** What may be said of an agent, the shortest first: its area, its role, both. */
function detailsOf(option: SessionAgentOption, areaName: AreaName): [area: string, role: string, both: string] {
  const area = option.area ? areaName(option.area) : '';
  const role = option.role?.trim() ?? '';
  return [area, role, joined(area, role)];
}

/** What tells the agents of one name apart: their areas, else their roles, else both, else both and a short piece of the id. */
function tellApart(group: readonly SessionAgentOption[], areaName: AreaName): string[] {
  const details = group.map((option) => detailsOf(option, areaName));
  // A role that ends in a number could be read as one of the numbered names.
  const distinct = (found: string[]) => found.every((detail) => detail && !ENDS_IN_NUMBER.test(detail)) && new Set(found.map(key)).size === found.length;
  const plain = [0, 1, 2].map((which) => details.map((detail) => detail[which]!)).find(distinct);
  if (plain) return plain;
  const pieces = group.map(({ ref }) => (UUID.test(ref) ? ref.slice(-6) : ref));
  return group.map(({ ref }, index) => joined(details[index]![2], `#${distinct(pieces) ? pieces[index] : ref}`));
}

export function assignNames(options: readonly SessionAgentOption[], areaName: AreaName): AssignNames {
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
    const group = [...found].sort((a, b) => a.ref.localeCompare(b.ref));
    const details = tellApart(group, areaName);
    const named = group.map((option, index) => {
      const name = option.name.trim();
      const plain = `${name} (${details[index]})`;
      // Another agent is really called that: it keeps its name, and this one says its id.
      const called = taken.has(key(plain)) ? `${name} (${joined(details[index]!, `#${option.ref}`)})` : plain;
      taken.add(key(called));
      return { called, option };
    });
    agents.push(...named);
    shared.set(group[0]!.name.trim(), named.map(({ called }) => called));
  }
  return { agents, shared, numbered: numberedNames(groups, shared, taken, areaName) };
}

function numberedNames(
  groups: ReadonlyMap<string, readonly SessionAgentOption[]>, shared: AssignNames['shared'], taken: ReadonlySet<string>, areaName: AreaName,
): Map<string, string> {
  const numbered = new Map<string, string>();
  for (const name of shared.keys()) {
    const details = new Set(['', ...groups.get(key(name))!.flatMap((option) => detailsOf(option, areaName))]);
    for (const detail of details) {
      for (let n = 1; n <= NUMBERED_TO; n += 1) {
        const old = `${name} (${`${detail} ${n}`.trim()})`;
        if (!taken.has(key(old))) numbered.set(old, name);
      }
    }
  }
  return numbered;
}
