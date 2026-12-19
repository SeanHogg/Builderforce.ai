/**
 * The `startRun` request fields that give the run its opening prompt and its tool surface, as DATA (split out of `brainRunHost.ts`).
 * Gates, the workspace's rules, the Agent Flow text and the grounding map are the HOST's: whatever the panel posted under
 * those keys of `opening` is overwritten. The brain assembles the one opening prompt from them (`openingSections.ts`).
 */
import type { PolicyGate } from "@builderforce/agent-tools";
import { resolveName } from "@seanhogg/builderforce-mcp";
import { nativeToolSpecs } from "../native/nativeRunTool";
import type { RunDirectives } from "../hooks/runHooks";
import type { ToolDef } from "../tools/fileTools";
import type { RunSpec } from "../child/childRunHost";

export function runOpeningFields(
  p: Pick<RunSpec, "systemPrompt" | "opening">,
  parts: {
    defs: readonly ToolDef[];
    gates: readonly PolicyGate[];
    directives: RunDirectives | undefined;
    grounding: string | undefined;
  },
) {
  const { defs, gates, directives, grounding } = parts;
  // The host's directive keys are the host's alone: a panel-supplied one is DROPPED even when the host has none (chat mode, a
  // sub-agent, a workspace with no rules or standards file), so a webview can never name the run's roles, rules or standards.
  // `grounding` is NOT one of them: the panel's workspace map stays the fallback while the host's scan has not landed yet, and
  // the host's own map replaces it whenever there is one.
  const { agentFlow: _panelAgentFlow, rules: _panelRules, standardsOverride: _panelStandards, ...panelOpening } = p.opening ?? {};
  return {
    resolvedSystemPrompt: p.systemPrompt,
    opening: {
      ...panelOpening, gates,
      ...(directives?.rules ? { rules: directives.rules } : {}),
      ...(directives?.standardsOverride ? { standardsOverride: directives.standardsOverride } : {}),
      ...(directives?.agentFlow ? { agentFlow: directives.agentFlow } : {}),
      ...(grounding ? { grounding } : {}),
    },
    tools: nativeToolSpecs(defs),
    // Local-domain substitutions keep their local names even when they started from a relay entry.
    wireToolNames: defs.flatMap(({ name, remote, wireName }) =>
      wireName && (remote || resolveName(wireName)?.source === "memory") ? [{ name, wireName }] : []),
  };
}
