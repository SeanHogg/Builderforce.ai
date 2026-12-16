/**
 * The Brain run host's ports with nothing of an editor attached: a fixed tool list (plus, on request, the spawn tools bound to the
 * run's OWN children, as `brainToolCatalog` adds them for a real run), a workspace root, the caller's model stream, a transient
 * run store and no memory. ONE builder for every in-process host that is not the extension: the host tests' kit
 * (`brainRunHostTestKit.ts`, which hands it the scripted gateway) and the pipeline bench's driver (`benchDriver.ts`, which hands
 * it the bench's model). Anything a caller names in `over` replaces the default.
 */

import type { ToolDef } from "../tools/fileTools";
import type { BrainRunHostPorts } from "./brainRunHostContract";
import { transientRunPersistence } from "../native/nativeRunStream";
import { subagentToolDef } from "../subagent/subagentTool";
import { subagentControlToolDefs } from "../subagent/subagentControlTools";

export function hostRunPorts(
  over: Partial<Omit<BrainRunHostPorts, "tools">> & { stream: BrainRunHostPorts["stream"]; tools?: ToolDef[]; delegation?: boolean; workspaceRoot?: () => string },
): BrainRunHostPorts {
  const { tools, delegation, ...rest } = over;
  return {
    tools: async (_projectId, children, signal) => [
      ...(tools ?? []),
      ...(delegation ? [subagentToolDef({ children }), ...subagentControlToolDefs(children, signal)] : []),
    ],
    workspaceRoot: () => "/workspace",
    persistence: transientRunPersistence(),
    evermind: () => undefined,
    labels: { blockedByPolicy: (r) => `blocked: ${r}` },
    ...rest,
  };
}
