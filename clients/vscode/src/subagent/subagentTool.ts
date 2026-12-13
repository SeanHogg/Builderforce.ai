/**
 * `spawn_agent` on the MACHINE — start ONE sub-agent alongside this run.
 *
 * Same schema as the cloud's (`@builderforce/agent-tools`), so a model that learned to
 * delegate in one surface delegates identically in the other. What differs here is that
 * the child does not run inside this tool call: it is started as an ordinary run with an
 * owner pointer (`childRunSpawner.ts`), the call returns its handle at once, and this run
 * keeps working. The child's report arrives in this run's inbox when it settles.
 *
 * The child is a CLONE of this run: the same catalog, the same approval gate, the same
 * execution. Nothing here decides what it may do.
 */

import { schemaForCapabilities, spawnAgentTool } from "@builderforce/agent-tools";
import { agentRosterNote, runSpawnAgent, spawnWriterClaims, type WriterHandle } from "@seanhogg/builderforce-brain-embedded";
import type { ToolDef } from "../tools/fileTools";
import { toolMutating } from "../tools/toolMutating";
import { EDITOR_DELEGATION_CAPS } from "../tools/localCapabilities";
import { childRequestOf, resolveChildPersona, type SubagentToolDeps } from "../child/childPersona";

export function subagentToolDef(deps: SubagentToolDeps & Required<Pick<SubagentToolDeps, "children">>): ToolDef {
  const schema = schemaForCapabilities(spawnAgentTool, EDITOR_DELEGATION_CAPS).function;
  /**
   * The writers claimed when their spawn was REQUESTED, before the approval prompt (the shared `spawnWriterClaims`: the web binds the
   * same one). `claimWriter` answers nothing for an owner that cannot spawn, so no flow state is made for a child that will never exist.
   */
  const claims = spawnWriterClaims<WriterHandle<number>>(
    (order) => deps.children.claimWriter?.(order),
    (what, error) => deps.children.report?.(what, error),
  );
  return {
    // A clone writer is claimed when the model asks for it, so a reviewer asked in the same batch waits for it even if approved first (AE-G089).
    onRequested: claims.onRequested,
    onAbandoned: claims.onAbandoned,
    onDispatching: claims.onDispatching,
    onSettled: claims.onSettled,
    name: schema.name,
    description: schema.description + agentRosterNote(deps.localAgentRoster ?? []),
    parameters: schema.parameters as Record<string, unknown>,
    // A child spawn is classified by the shared catalog (mutate): it asks like any other mutation.
    mutating: toolMutating(schema.name),
    // The checks, refusals and result shape are the shared `runSpawnAgent` (the web runs the same); this binds who a child runs as and how it starts.
    execute: async (args) => {
      // The claim made at the request (if any): handed to the child on a spawn, else (refused, failed) settled here so no reviewer waits for it.
      const { handle: claim, order } = claims.take(args);
      let handedOver = false;
      try {
        return await runSpawnAgent(args, {
          resolve: async (asAgent, role) => {
            const who = await resolveChildPersona(deps, asAgent, role);
            return who.ok ? { ok: true, as: childRequestOf(who), ...(who.note ? { note: who.note } : {}) } : who;
          },
          handOff: {
            // The child runs on beside this run: the call answers with its handle at once.
            spawn: (request) => {
              const started = deps.children.spawn({ label: request.label, task: request.task, role: request.role, ...(request.context ? { context: request.context } : {}), ...(claim ? { writerClaim: claim } : {}), ...(order !== undefined ? { batchOrder: order } : {}), ...(request.as as ReturnType<typeof childRequestOf>) });
              handedOver = started.ok;
              return started.ok ? { ...started, running: true } : started;
            },
          },
        });
      } finally {
        if (!handedOver) claim?.done();
      }
    },
  };
}
