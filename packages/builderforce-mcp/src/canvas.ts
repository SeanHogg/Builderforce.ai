/**
 * The canvas tools over MCP (Agent World convergence, phase E): the SAME catalog a manifest agent is granted
 * (`CANVAS_AGENT_TOOLS`, `@builderforce/creation-canvas-contract`), listed for any MCP host, each call forwarded to
 * the canvas host connected now. The canvas host runs it through its own BrainAction handler, behind its grant gate;
 * with no canvas connected the call is refused with the code `unavailable`, never thrown.
 *
 * Serve it with `createMcpServer(canvasMcpCatalog(() => host), options)` (`./server`).
 */
import {
  CANVAS_AGENT_TOOLS,
  canvasAgentToolFunctionName,
  canvasAgentToolOf,
  canvasAgentToolUnavailable,
} from "@builderforce/creation-canvas-contract";
import { normalizeInputSchema, type McpToolEntry, type ToolInputSchema } from "./tool.js";

/** The surface tag every canvas tool entry carries. */
export const CANVAS_MCP_SURFACE = "canvas";

/** The canvas a call is forwarded to: the open board's host (a browser tab, a VS Code canvas webview). */
export interface CanvasMcpHost {
  /** Run one canvas tool by its manifest key (`canvas.objects.add`). A refusal is data (`{ ok: false, code, reason }`). */
  call(key: string, args: Record<string, unknown>): Promise<unknown>;
  /** The argument schema of the action behind `key`, when the host can read it (its registered BrainAction). */
  schema?(key: string): Record<string, unknown> | undefined;
}

/** The canvas tool entries, in catalog order: name `canvas_objects_add`, the catalog's description, the host's schema when known. */
export function canvasMcpToolEntries(schemaOf?: (key: string) => Record<string, unknown> | undefined): McpToolEntry[] {
  return CANVAS_AGENT_TOOLS.map((tool) => ({
    name: canvasAgentToolFunctionName(tool.key),
    description: tool.description,
    inputSchema: normalizeInputSchema(schemaOf?.(tool.key) ?? {}) as ToolInputSchema,
    effect: tool.mutates ? "write" : "read",
    surfaces: [CANVAS_MCP_SURFACE],
  }));
}

/** An MCP tool catalog (`createMcpServer`) over the canvas host `connected()` returns now (null: none). */
export function canvasMcpCatalog(connected: () => CanvasMcpHost | null) {
  return {
    list: (): McpToolEntry[] => {
      const host = connected();
      return canvasMcpToolEntries(host?.schema ? (key) => host.schema!(key) : undefined);
    },
    async call(entry: McpToolEntry, args: Record<string, unknown>): Promise<unknown> {
      const tool = canvasAgentToolOf(entry.name);
      if (!tool) return { ok: false, code: "not_canvas_tool", reason: `\`${entry.name}\` is not a canvas tool.` };
      const host = connected();
      if (!host) return { ok: false, ...canvasAgentToolUnavailable(entry.name) };
      return host.call(tool.key, args);
    },
  };
}
