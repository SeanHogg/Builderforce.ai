/**
 * The workforce's canvas tools over HTTP (WC-G022): ONE client for `POST /api/workforce/canvas-tool`, shared by every host
 * that has no open canvas to run a granted `canvas.*` tool on — the web page when no tab holds the board, and a cloud
 * session container (through the host relay). The client decides nothing about grants: the API reads the agent's grants and
 * autonomy from the board's stored manifest and answers a refusal as data.
 *
 * Never throws: a refusal is `{ ok:false, code, reason }` (the in-tab host's outcome vocabulary, so the agent's model reads
 * why), a transport or HTTP failure is `{ ok:false, code:'unavailable', reason }` carrying what went wrong.
 */
import type { ToolExtension } from "@builderforce/agent-run";
import { CANVAS_BOARD_TOOL_SCHEMAS, canvasAgentToolFunctionName, grantedCanvasAgentTools, type CanvasAgentToolRefusalCode } from "@builderforce/creation-canvas-contract";
import type { FetchJson } from "./fetchJson.js";

export const CANVAS_TOOL_PATH = "/api/workforce/canvas-tool";

export type CanvasToolOutcome = { ok: true; result: unknown } | { ok: false; code: CanvasAgentToolRefusalCode; reason: string };

export interface CanvasToolHttpOptions {
  /** The host's ONE authenticated transport (shared with the workforce's memory, checkpoints and inbox). */
  fetchJson: FetchJson;
}

export interface CanvasToolCall {
  /** The board (creation session) the tool runs on. */
  sessionId: string;
  /** Only WHO is calling: the API reads the agent's grants from the stored manifest. */
  agent: { id: string; name?: string };
  /** The tool's catalog key (`canvas.objects.add`), not the model's function name. */
  tool: string;
  args: Record<string, unknown>;
}

export interface CanvasToolHttpClient {
  call(input: CanvasToolCall): Promise<CanvasToolOutcome>;
}

/**
 * The model-facing schemas of the canvas tools `agent` is granted, with the contract's real argument schema each — for a host
 * with no open canvas to read the actions' own from (the page with no tab holding the board, a cloud container).
 */
export function grantedCanvasToolSchemas(agent: { tools: readonly string[] }): ReturnType<ToolExtension["schemas"]> {
  return grantedCanvasAgentTools(agent.tools).map((tool) => ({
    type: "function" as const,
    function: { name: canvasAgentToolFunctionName(tool.key), description: tool.description, parameters: (CANVAS_BOARD_TOOL_SCHEMAS[tool.key] ?? { type: "object", properties: {} }) as never },
  }));
}

const REFUSAL_CODES: ReadonlySet<string> = new Set<CanvasAgentToolRefusalCode>(["not_canvas_tool", "not_granted", "grants_pending", "unavailable", "invalid_arguments"]);

/** The workforce speaks the in-tab refusal vocabulary: the API's own extra codes read as `invalid_arguments` / `unavailable`, reason intact. */
function refusalCode(code: unknown): CanvasAgentToolRefusalCode {
  if (code === "rejected_by_gate") return "invalid_arguments";
  return typeof code === "string" && REFUSAL_CODES.has(code) ? (code as CanvasAgentToolRefusalCode) : "unavailable";
}

const unavailable = (reason: string): CanvasToolOutcome => ({ ok: false, code: "unavailable", reason });

export function createCanvasToolHttpClient({ fetchJson }: CanvasToolHttpOptions): CanvasToolHttpClient {
  return {
    async call(input) {
      try {
        const answer = await fetchJson(CANVAS_TOOL_PATH, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sessionId: input.sessionId, tool: input.tool, arguments: input.args, agent: input.agent }),
        });
        const body = answer.body as { ok?: unknown; result?: unknown; code?: unknown; reason?: unknown; error?: unknown } | null;
        if (answer.status < 200 || answer.status >= 300) {
          const why = typeof body?.error === "string" ? body.error : `status ${answer.status}`;
          return unavailable(`The canvas API refused the call (${why}). Nothing changed.`);
        }
        if (!body || typeof body !== "object") return unavailable("The canvas API answered without a result. Nothing changed.");
        if (body.ok === true) return { ok: true, result: body.result };
        return { ok: false, code: refusalCode(body.code), reason: typeof body.reason === "string" ? body.reason : "The canvas call was refused." };
      } catch (error) {
        // Reported to the agent (its model tells the person); the transport has already reported the failure to its own surface.
        return unavailable(`The canvas API could not be reached (${error instanceof Error ? error.message : String(error)}). Nothing changed.`);
      }
    },
  };
}
