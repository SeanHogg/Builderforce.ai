/**
 * `spawn_agents` — several sub-agents, side by side, on the MACHINE.
 *
 * WHY: chat #126 was handed a PRD with eight named workstreams and worked through them
 * one tool call at a time. This starts up to `MAX_WORKSTREAMS` children in ONE call — and
 * it is what a planner's `hand_off` fans its tasks out to.
 *
 * The schema and the parsing are the shared ones in `@builderforce/agent-tools`. What is
 * editor-shaped is only how a child RUNS: as an ordinary run with an owner pointer
 * (`childRunSpawner.ts`) — a clone of its owner — started here and left working; the
 * call returns every handle at once and the owner carries on.
 */

import {
  executeWorkstreams,
  schemaForCapabilities,
  spawnAgentsTool,
} from "@builderforce/agent-tools";
import type { ToolDef } from "../tools/fileTools";
import { toolMutating } from "../tools/toolMutating";
import { EDITOR_DELEGATION_CAPS } from "../tools/localCapabilities";
import { agentRosterNote } from "@seanhogg/builderforce-brain-embedded";
import { childRequestOf, resolveChildPersona, type SubagentToolDeps } from "../child/childPersona";

export { LIVE_FANOUT_NEXT, MAX_WORKSTREAMS } from "@builderforce/agent-tools";

export function subagentFanOutToolDef(deps: SubagentToolDeps & Required<Pick<SubagentToolDeps, "children">>): ToolDef {
  const schema = schemaForCapabilities(spawnAgentsTool, EDITOR_DELEGATION_CAPS).function;
  return {
    name: schema.name,
    description: schema.description + agentRosterNote(deps.localAgentRoster ?? []),
    parameters: schema.parameters as Record<string, unknown>,
    // Classified by the shared catalog (mutate), as `spawn_agent` is.
    mutating: toolMutating(schema.name),
    execute: async (args) => {
      const result = await executeWorkstreams(args.workstreams, {
        live: EDITOR_DELEGATION_CAPS.has("orchestrate.live"),
        async prepare(w) {
          const who = await resolveChildPersona(deps, w.asAgent, w.role, w.ticket);
          if (!who.ok) return who.error;
          return () => ({
            ...deps.children.spawn({
              label: w.label, task: w.task, role: w.role,
              ...(w.context ? { context: w.context } : {}),
              ...(w.ticket ? { ticket: w.ticket } : {}),
              ...childRequestOf(who),
            }),
            ...(who.note ? { staffing: who.note } : {}),
          });
        },
      });
      return JSON.stringify(result.data);
    },
  };
}
