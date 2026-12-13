import type { ContentBlock, PlanEntry, SessionUpdate, ToolCallStatus, ToolKind } from "@agentclientprotocol/sdk";
import { FINISHED } from "../acp/acpTurnMapping";
import type { BrainTraceEvent, ContentPart } from "@seanhogg/builderforce-brain-embedded";

/**
 * The pure halves of a local agent's run in the chat (`localAgentWebviewRun.ts`): what the agent's session updates become in the
 * run store (streamed reply text, trace rows, tool announcements) and what the person's turn becomes as the agent's prompt. No
 * process, no store - so they are unit-tested without either.
 */

/** A finished tool call as the panel's `run.tool` announces it. */
export interface FinishedTool {
  name: string;
  label: string;
  mutating: boolean;
  ok: boolean;
  /** The file an edit/delete/move wrote (see `writtenPathOf`), for the Visualization's "Written by". */
  path?: string;
}

/** Kinds whose first location is the file written (a command's location is where it ran, not what it wrote). */
const FILE_WRITE_KINDS: ReadonlySet<ToolKind> = new Set(["edit", "delete", "move"]);

/**
 * The file path a finished ACP tool call wrote, only for an edit/delete/move kind; else undefined. An edit/delete names the file
 * in its FIRST non-empty location; a move lists the source first and the destination LAST, and the destination is the file
 * that now exists, so a move takes the last non-empty location.
 */
export function writtenPathOf(kind: ToolKind | undefined, locations: ReadonlyArray<{ path?: string }> | null | undefined): string | undefined {
  if (kind === undefined || !FILE_WRITE_KINDS.has(kind)) return undefined;
  const named = (locations ?? []).flatMap((l) => (typeof l?.path === "string" && l.path !== "" ? [l.path] : []));
  return (kind === "move" ? named[named.length - 1] : named[0]) || undefined;
}

/** Where a run's mapped output goes. */
export interface RunEffects {
  /** Reply text to append to the live bubble. */
  text(delta: string): void;
  /** One completed step for the run's trace. */
  trace(event: BrainTraceEvent): void;
  /** A tool call finished. */
  toolFinished(tool: FinishedTool): void;
}

/** The tool kinds that change the workspace (a command may). */
const MUTATING_KINDS: ReadonlySet<ToolKind> = new Set(["edit", "delete", "move", "execute"]);
const PLAN_MARK: Record<PlanEntry["status"], string> = { pending: "[ ]", in_progress: "[~]", completed: "[x]" };

interface OpenTool {
  title: string;
  kind: ToolKind | undefined;
  rawInput: unknown;
  locations: ReadonlyArray<{ path?: string }> | null | undefined;
  startedAt: number;
}

/** What {@link createRunUpdateMapper} answers. */
export interface RunUpdateMapper {
  write(update: SessionUpdate): void;
  /** The reply streamed so far, whole. */
  reply(): string;
  /** Close the tool calls the agent never finished (a cancelled or failed turn) as unfinished rows, so the trace shows them. */
  flush(): void;
}

/**
 * Map ONE turn's session updates onto a run: `agent_message_chunk` text streams; a tool call becomes one `tool` trace row (and a
 * `run.tool` announcement) when it finishes, carrying its title, input and output; a plan becomes one `message` row; thoughts are
 * not shown. It remembers each call's title and input, since an update may carry only the id.
 */
export function createRunUpdateMapper(effects: RunEffects, now: () => number = Date.now): RunUpdateMapper {
  const open = new Map<string, OpenTool>();
  let reply = "";

  const finish = (toolCallId: string, status: ToolCallStatus, output: unknown): void => {
    const tool = open.get(toolCallId);
    if (!tool) return;
    open.delete(toolCallId);
    const ok = status === "completed";
    const at = now();
    const input = tool.rawInput && typeof tool.rawInput === "object" ? tool.rawInput as Record<string, unknown> : {};
    // Some adapters put an edit's target in rawInput instead of ACP locations.
    const target = input.file_path ?? input.path;
    const locations = tool.locations?.length ? tool.locations : typeof target === "string" ? [{ path: target }] : [];
    const path = writtenPathOf(tool.kind, locations);
    const recordedWrite = ok && path;
    effects.trace({
      ts: new Date(at).toISOString(),
      category: "tool",
      label: recordedWrite ? (tool.kind === "delete" ? "delete_file" : "edit_file") : tool.title,
      args: recordedWrite ? { ...input, path } : tool.rawInput ?? {},
      result: output ?? status,
      durationMs: Math.max(0, at - tool.startedAt),
      ...(ok ? {} : { isError: true }),
    });
    effects.toolFinished({ name: tool.title, label: tool.title, mutating: tool.kind !== undefined && MUTATING_KINDS.has(tool.kind), ok, ...(path ? { path } : {}) });
  };

  return {
    write(update) {
      switch (update.sessionUpdate) {
        case "agent_message_chunk":
          if (update.content.type === "text") {
            reply += update.content.text;
            effects.text(update.content.text);
          }
          return;
        case "tool_call":
          open.set(update.toolCallId, { title: update.title, kind: update.kind, rawInput: update.rawInput, locations: update.locations, startedAt: now() });
          if (update.status && FINISHED.has(update.status)) finish(update.toolCallId, update.status, update.rawOutput);
          return;
        case "tool_call_update": {
          const tool = open.get(update.toolCallId);
          if (tool) {
            if (update.title) tool.title = update.title;
            if (update.kind) tool.kind = update.kind;
            if (update.rawInput !== undefined) tool.rawInput = update.rawInput;
            if (update.locations && update.locations.length > 0) tool.locations = update.locations;
          }
          if (update.status && FINISHED.has(update.status)) finish(update.toolCallId, update.status, update.rawOutput);
          return;
        }
        case "plan":
          effects.trace({
            ts: new Date(now()).toISOString(),
            category: "message",
            label: "agent.plan",
            result: update.entries.map((e) => `${PLAN_MARK[e.status]} ${e.content}`).join("\n"),
          });
          return;
        default:
          // Thoughts, usage, modes and commands have no place in the run's transcript.
          return;
      }
    },
    reply: () => reply,
    flush() {
      for (const id of [...open.keys()]) finish(id, "failed", "not finished");
    },
  };
}

/** The person's words as plain text, line breaks kept (an agent is handed code and lists, so none are folded). */
export function turnText(userTurn: string | readonly ContentPart[] | undefined): string {
  if (typeof userTurn === "string") return userTurn;
  if (!Array.isArray(userTurn)) return "";
  return userTurn.flatMap((part) => (part && part.type === "text" && typeof part.text === "string" ? [part.text] : [])).join("\n");
}

const DATA_URL = /^data:([^;,]+);base64,(.+)$/s;

/**
 * The agent's prompt: the person's turn, then its pictures as ACP image blocks (the client drops them, said in the log, for an agent
 * that did not advertise image prompts), then what they attached (the editor references the panel already inlined as a context block).
 * A picture that is not an inline data URL cannot be sent and is reported through `onSkipped` with how many.
 */
export function promptBlocksFor(
  userTurn: string | readonly ContentPart[] | undefined,
  turnContext: string | undefined,
  onSkipped: (count: number) => void = () => undefined,
): ContentBlock[] {
  const blocks: ContentBlock[] = [{ type: "text", text: turnText(userTurn) }];
  let skipped = 0;
  if (Array.isArray(userTurn)) {
    for (const part of userTurn as readonly ContentPart[]) {
      if (!part || part.type !== "image_url") continue;
      const match = DATA_URL.exec(part.image_url?.url ?? "");
      if (match) blocks.push({ type: "image", mimeType: match[1]!, data: match[2]! });
      else skipped += 1;
    }
  }
  if (skipped > 0) onSkipped(skipped);
  if (turnContext?.trim()) blocks.push({ type: "text", text: turnContext });
  return blocks;
}
