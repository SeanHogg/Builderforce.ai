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
  CANVAS_BOARD_TOOL_SCHEMAS,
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
    // The host's own schema when it has one (an open canvas), else the contract's: every host lists real arguments.
    inputSchema: normalizeInputSchema(schemaOf?.(tool.key) ?? CANVAS_BOARD_TOOL_SCHEMAS[tool.key] ?? {}) as ToolInputSchema,
    effect: tool.mutates ? "write" : "read",
    surfaces: [CANVAS_MCP_SURFACE],
  }));
}

/**
 * The canvas host that needs no open tab (WC-G022): each call goes to the Builderforce API, which applies it to the
 * board's persisted graph and broadcasts to any open tab. Serve it with
 * `createMcpServer(canvasMcpCatalog(() => canvasApiHost({ ... })), options)` from a VS Code extension, an external MCP
 * client's stdio bridge or a headless run — the canvas tools then work wherever builderforce-mcp runs.
 */
export function canvasApiHost(options: {
  /** API origin, e.g. `https://api.builderforce.ai`. */
  baseUrl: string;
  /** A tenant API key (`bfk_…`) or user token. */
  token: string;
  /** The board (creation session) the tools act on. */
  sessionId: string;
  /** The calling agent and its manifest grants; omit for a person's own MCP client. */
  agent?: { id: string; tools: readonly string[]; name?: string };
  grantsAccepted?: boolean;
  fetch?: (input: string, init: RequestInit) => Promise<Response>;
}): CanvasMcpHost {
  const fetcher = options.fetch ?? fetch;
  const url = `${options.baseUrl.replace(/\/+$/, "")}/api/creation-sessions/${encodeURIComponent(options.sessionId)}/agent-canvas-tool`;
  return {
    async call(key, args) {
      const response = await fetcher(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${options.token}` },
        body: JSON.stringify({
          tool: key,
          arguments: args,
          ...(options.agent ? { agent: options.agent } : {}),
          ...(options.grantsAccepted === undefined ? {} : { grantsAccepted: options.grantsAccepted }),
        }),
      });
      if (!response.ok) return { ok: false, code: "unavailable", reason: `The canvas API refused the call (HTTP ${response.status}). Nothing changed.` };
      const body = (await response.json()) as { ok?: boolean; result?: unknown; code?: string; reason?: string };
      return body.ok === false ? { ok: false, code: body.code ?? "unavailable", reason: body.reason ?? "The canvas call was refused." } : body.result;
    },
  };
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
