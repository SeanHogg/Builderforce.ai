/**
 * THE AGENT-TEAM TOOL — one tool, three thin bindings (Agent World convergence D4).
 *
 * "Add an agent team (or one agent) to the app" is ONE use case — `applyAgentTeam` / `applyAgentDeclaration` in
 * `@builderforce/ide-templates/kits` — offered to a model on three surfaces. Each surface prefixes its tool names its
 * own way (`canvas_*` on the web canvas, `workspace_*` in the VS Code extension, `app_manifest.*` in the API's built-in
 * MCP catalog), so the binding names differ; the tool is the same. They are spelled ONCE here, so every description
 * that points a model at "this surface's agent-team tool" names the real one, and a rename is one edit.
 *
 * Model-facing: English, not localized.
 */

/** The canvas binding's name — a literal, so the canvas tool-contract guard resolves `name: CANVAS_AGENT_TEAM_TOOL`. */
export const CANVAS_AGENT_TEAM_TOOL = 'canvas_add_agent_team';

/** The surfaces the agent-team tool is bound on. */
export type AgentTeamToolSurface = 'canvas' | 'workspace' | 'cloud';

/** The one tool's id, and its name on each surface. */
export const AGENT_TEAM_TOOL = {
  id: 'add_agent_team',
  bindings: {
    /** The web Creation Canvas (`frontend/src/lib/canvasAgentTeamTool.ts`). */
    canvas: CANVAS_AGENT_TEAM_TOOL,
    /** The VS Code extension (`clients/vscode/src/tools/addAgentTeamTool.ts`). */
    workspace: 'workspace_add_agent_team',
    /** The API's built-in MCP catalog (`api/src/application/llm/appManifestToolCatalog.ts`). */
    cloud: 'app_manifest.add_agent_team',
  },
} as const satisfies { id: string; bindings: Record<AgentTeamToolSurface, string> };

/** The tool's name on `surface`. */
export function agentTeamToolName(surface: AgentTeamToolSurface): string {
  return AGENT_TEAM_TOOL.bindings[surface];
}

/** "canvas_add_agent_team on the web, workspace_add_agent_team in VS Code" — for a description that spans surfaces. */
export const AGENT_TEAM_TOOL_BY_SURFACE = `${AGENT_TEAM_TOOL.bindings.canvas} on the web, ${AGENT_TEAM_TOOL.bindings.workspace} in VS Code`;
