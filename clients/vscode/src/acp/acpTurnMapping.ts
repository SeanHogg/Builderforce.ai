import type { PermissionOption, PermissionOptionKind, RequestPermissionResponse, SessionUpdate, ToolCallStatus, ToolKind } from "@agentclientprotocol/sdk";
import type { ToolCallDecision } from "../chat/confirmToolCall";
import { toolResultLine, type TurnSink } from "../chat/turnSink";

/**
 * The pure halves of the ACP runtime client (`acpRuntimeClient.ts`): how the person's answer
 * becomes an ACP permission outcome, and how the runtime's session updates become the same
 * chat output the in-process turn writes. No process, no connection - so they are unit-tested
 * without either.
 */

/** The option each answer selects; `cancelled` selects none. */
const OPTION_KIND_FOR: Record<Exclude<ToolCallDecision, "cancelled">, PermissionOptionKind> = {
  apply: "allow_once",
  skip: "reject_once",
};

const CANCELLED: RequestPermissionResponse = { outcome: { outcome: "cancelled" } };

/**
 * The permission response for the person's answer: Apply selects the runtime's `allow_once`
 * option, Skip its `reject_once` option, a dismissed prompt is `cancelled`. An answer the
 * runtime offered no option for is `cancelled` too - nothing is approved that was not offered.
 */
export function permissionResponseFor(decision: ToolCallDecision, options: readonly PermissionOption[]): RequestPermissionResponse {
  if (decision === "cancelled") return CANCELLED;
  const option = options.find((o) => o.kind === OPTION_KIND_FOR[decision]);
  return option ? { outcome: { outcome: "selected", optionId: option.optionId } } : CANCELLED;
}

/**
 * The response for a run the person switched Auto on for: the agent's `allow_once` option, with nobody asked. Never `allow_always`
 * (a persistent grant the person did not give): an agent that offered no `allow_once` is answered `cancelled`.
 */
export function autoApproveResponse(options: readonly PermissionOption[]): RequestPermissionResponse {
  return permissionResponseFor("apply", options);
}

/** The ACP tool kinds that change the workspace's files. */
const FILE_CHANGING_KINDS: ReadonlySet<ToolKind> = new Set<ToolKind>(["edit", "delete", "move"]);

/** Whether an agent's permission request would change files (its tool call's ACP `kind`). An unknown or missing kind is not an edit. */
export function changesFiles(toolCall: { kind?: ToolKind | null }): boolean {
  return !!toolCall.kind && FILE_CHANGING_KINDS.has(toolCall.kind);
}

/** The tool-call statuses that end a call. */
export const FINISHED: ReadonlySet<ToolCallStatus> = new Set(["completed", "failed"]);

/**
 * A writer of ONE turn's session updates into its {@link TurnSink}, mirroring the in-process
 * turn's events: streamed reply text as markdown, a starting tool call as progress, a finished
 * one as its ✓/✗ line. It remembers each tool call's title, since an update may carry only the id.
 */
export function sessionUpdateWriter(sink: TurnSink): (update: SessionUpdate) => void {
  const titles = new Map<string, string>();
  const finish = (toolCallId: string, status: ToolCallStatus | null | undefined): void => {
    if (status && FINISHED.has(status)) sink.markdown(toolResultLine(titles.get(toolCallId) ?? toolCallId, status === "completed"));
  };
  return (update) => {
    switch (update.sessionUpdate) {
      case "agent_message_chunk":
        if (update.content.type === "text") sink.markdown(update.content.text);
        return;
      case "tool_call":
        titles.set(update.toolCallId, update.title);
        sink.progress(update.title);
        finish(update.toolCallId, update.status);
        return;
      case "tool_call_update":
        if (update.title) titles.set(update.toolCallId, update.title);
        finish(update.toolCallId, update.status);
        return;
      default:
        // Thoughts, plans, usage, modes and commands have no place in the chat-session view the in-process turn renders either.
        return;
    }
  };
}
