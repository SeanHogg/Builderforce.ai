/** Independent host reads start only after governance. The catalog needs directives
 * for tool hooks, but reads the run's chat identity lazily at dispatch. */
import type { RunSpec } from "../child/childRunHost";
import type { HostMeasure } from "../run/hostWorkflow";
import type { BrainRunHostPorts } from "./brainRunHostContract";
import { bindHostRunTools, type HostRunToolsInput } from "./hostRunTools";
import { bindIdentityWithin, catalogIdentity, CHAT_IDENTITY_TIMEOUT_MS } from "./runIdentity";
import { setupRunModel } from "./runModelSetup";

type SetupInput = Omit<HostRunToolsInput, "directives" | "identity"> & {
  measure: HostMeasure;
  stopped: () => boolean;
  spawnIndex: number | undefined;
};

export async function hostSetup(ports: BrainRunHostPorts, p: RunSpec, input: SetupInput) {
  const { measure, stopped, spawnIndex, ...base } = input;
  const { key, chatId, projectId, broadcast } = base;
  const directives = measure("host_directives", () => ports.directives?.(p.child ? "subagent" : "run", p.chatMode));
  const grounding = measure("host_grounding", () => ports.grounding?.());
  const identity = measure("host_identity_bind", () => bindIdentityWithin(
    ports.chatIdentity ? () => ports.chatIdentity!(chatId) : undefined,
    ports.chatIdentityTimeoutMs ?? CHAT_IDENTITY_TIMEOUT_MS,
  ));
  const model = measure("host_model_setup", () => setupRunModel(ports, p, key, chatId, projectId, broadcast, spawnIndex));
  const toolIdentity = ports.chatIdentity ? catalogIdentity(chatId, identity) : undefined;
  const catalog = directives.then(async rules => {
    if (stopped()) return;
    const tools = await measure("host_tool_catalog",
      () => bindHostRunTools(ports, p, { ...base, directives: rules, identity: toolIdentity }),
      ({ defs, cacheHit }) => ({ tools: defs.length, ...(cacheHit === undefined ? {} : { cacheHit }) }),
    );
    return { directives: rules, tools };
  });

  // Drain started branches even on failure. No late span or approval registration
  // can then land on the next turn of the same chat.
  const [opening, binding, transport, surface] = await Promise.allSettled([grounding, identity, model, catalog]);
  if (stopped()) return;
  if (opening.status === "rejected") throw opening.reason;
  if (binding.status === "rejected") throw binding.reason;
  if (transport.status === "rejected") throw transport.reason;
  if (surface.status === "rejected") throw surface.reason;
  if (!surface.value) return;
  return { ...surface.value, grounding: opening.value, identity: binding.value, model: transport.value };
}
