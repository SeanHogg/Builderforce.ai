import type { WorkspaceMcpTool } from "@builderforce/agent-tools/workspace-mcp";
import { advertiseName, normalizeInputSchema } from "@seanhogg/builderforce-mcp";
import { mapWorldReport, WORLD_REPORT_MAX_EVENTS, WORLD_REPORT_MAX_TEXT, WORLD_REPORT_TYPES, WORLD_REPORT_STATES } from "./agentWorldSources";

/**
 * The workspace MCP server's `world_report` tool: an agent connected over MCP reports its own presence, tools, status, words
 * and written files into the Agent World. `report` is the installed hub's `report` (`installAgentWorld`), which checks every
 * event with `mapWorldReport` (asks and approvals are never accepted) and logs one it rejects; the tool rejects it too.
 */
export function createWorldReportMcpTool(report: (raw: unknown) => void, trusted: () => boolean): WorkspaceMcpTool {
  return {
    name: advertiseName("workspace", "world_report"),
    legacyName: "world_report",
    description:
      "Report what you are doing to the BuilderForce Agent World, so the person sees you at work. Send one event or a list of " +
      `at most ${WORLD_REPORT_MAX_EVENTS}: agent.joined, agent.tool, agent.status, agent.said, file.changed or agent.left. ` +
      `Every event needs your own stable agentId; strings longer than ${WORLD_REPORT_MAX_TEXT} characters are cut. Paths only, never file contents or secrets.`,
    effect: "write",
    // The report changes only what the Agent World shows, and every event is checked by the host before it is shown.
    approveWrite: trusted,
    surfaces: ["workspace"],
    inputSchema: normalizeInputSchema({
      type: "object",
      properties: {
        events: {
          type: "array",
          maxItems: WORLD_REPORT_MAX_EVENTS,
          items: {
            type: "object",
            properties: {
              type: { type: "string", enum: [...WORLD_REPORT_TYPES] },
              agentId: { type: "string" },
              role: { type: "string" },
              name: { type: "string" },
              tool: { type: "string" },
              phase: { type: "string", enum: ["start", "end"] },
              label: { type: "string" },
              ok: { type: "boolean" },
              path: { type: "string" },
              state: { type: "string", enum: [...WORLD_REPORT_STATES] },
              task: { type: "string" },
              text: { type: "string" },
              reason: { type: "string" },
            },
            required: ["type", "agentId"],
          },
        },
      },
      required: ["events"],
      additionalProperties: false,
    }),
    async run({ events }) {
      if (!trusted()) throw new Error("A trusted workspace is required");
      if (!Array.isArray(events)) throw new Error("events must be a list of Agent World events");
      // Checked here first so the CALLER hears what was wrong (the hub's own check only logs it).
      mapWorldReport(events);
      report(events);
      return { ok: true, reported: events.length };
    },
  };
}
