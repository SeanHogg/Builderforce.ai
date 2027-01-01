import { personaAgentOf } from "@seanhogg/builderforce-brain-embedded";
import type { RunSpec } from "../child/childRunHost";

/** The workspace's own id of the agent a run works as: a sub-agent's delegate, or the persona picked for the chat. Undefined: none. */
export function runAgentRef(spec: Pick<RunSpec, "child" | "opening"> | undefined): string | undefined {
  if (spec?.child) return spec.child.lineage.agent?.ref;
  const persona = spec?.opening?.persona;
  return persona && personaAgentOf(persona.choice, persona.agents)?.ref;
}
