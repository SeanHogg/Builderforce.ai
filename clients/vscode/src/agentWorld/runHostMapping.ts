import type { ProtocolBody } from "@builderforce/agent-world";
import { clipText } from "@builderforce/spend-contract";
import type { RunHostMessage } from "../brain/brainRunHostProtocol";
import { callObjects } from "../shared/callObjects";
import { runAgentId } from "./agentRunKey";

/**
 * What the run host's relay means in the World: `run.sync` (running / paused / said), `run.tool` (one finished call) and
 * `run.settled|failed`. Pure: `agentWorldSources.ts` holds each run's track between messages and feeds the bodies to the hub.
 */

/** What the source remembers of one run between messages. */
export interface RunTrack {
  phase: "thinking" | "executing";
  running: boolean;
  asked: boolean;
  /** Held by a Pause (`snapshot.paused`); absent while not. */
  paused?: true;
}

export interface RunHostMapping {
  bodies: ProtocolBody[];
  /** The run's track after this message; undefined when the run ended (forget it). */
  track: RunTrack | undefined;
  /** The agent the run belonged to, when this message ended it (its claim is released). */
  ended?: string;
}

type MessageOf<T extends RunHostMessage["type"]> = Extract<RunHostMessage, { type: T }>;
type SyncMessage = MessageOf<"run.sync">;

const confirmIdOf = (agentId: string): string => `${agentId}:confirm`;

const joinOf = (runKey: number, agentRef: string | null | undefined): ProtocolBody =>
  ({ type: "agent.joined", agentId: runAgentId(runKey), role: runKey > 0 ? "chat" : "child", source: runKey > 0 ? "chat" : "child", ...(agentRef === undefined ? {} : { agentRef }) });

/** The last assistant words an `appended` delta carries (a message's content is text for a plain reply). */
function lastAssistantText(appended: readonly unknown[]): string | undefined {
  for (let i = appended.length - 1; i >= 0; i -= 1) {
    const message = appended[i] as { role?: unknown; content?: unknown } | undefined;
    if (message?.role === "assistant" && typeof message.content === "string" && message.content.trim() !== "") return message.content;
  }
  return undefined;
}

/** The model started to think: a run began, or reply text came after a tool. */
function thinkingBodies(agentId: string, { snapshot: { running }, text }: SyncMessage, previous: RunTrack | undefined): ProtocolBody[] {
  if (!running) return [];
  if (!previous?.running) return [{ type: "agent.status", agentId, state: "thinking", newRun: true }];
  return text !== "" && previous.phase === "executing" ? [{ type: "agent.status", agentId, state: "thinking" }] : [];
}

/** A call began to wait for the person's confirm, or stopped waiting. */
function confirmBodies(agentId: string, pending: SyncMessage["snapshot"]["pendingConfirm"] | undefined, wasAsked: boolean): ProtocolBody[] {
  if (pending && !wasAsked) {
    return [{ type: "agent.waiting", agentId, askId: confirmIdOf(agentId), kind: "approval", question: clipText(pending.name), options: [], tool: pending.name, ...callObjects(pending.args) }];
  }
  return !pending && wasAsked ? [{ type: "agent.answered", askId: confirmIdOf(agentId) }] : [];
}

function mapSync(message: SyncMessage, previous: RunTrack | undefined, agentRef: string | null | undefined): RunHostMapping {
  const agentId = runAgentId(message.chatId);
  const { running, pendingConfirm, appended } = message.snapshot;
  const thinking = thinkingBodies(agentId, message, previous);
  const said = lastAssistantText(appended);
  // A Pause holds the run at a step boundary, a Resume lets it go on: the figure stands still and its plate reads "Paused".
  const paused = message.snapshot.paused === true;
  return {
    bodies: [
      ...(previous ? [] : [joinOf(message.chatId, agentRef)]),
      ...thinking,
      ...confirmBodies(agentId, pendingConfirm, previous?.asked === true),
      ...(said === undefined ? [] : [{ type: "agent.said" as const, agentId, text: said }]),
      ...(paused === (previous?.paused === true) ? [] : [{ type: "agent.status" as const, agentId, paused }]),
    ],
    track: {
      phase: thinking.length > 0 ? "thinking" : previous?.phase ?? "thinking",
      running,
      asked: Boolean(pendingConfirm),
      ...(paused ? { paused: true as const } : {}),
    },
  };
}

function mapTool(message: MessageOf<"run.tool">, previous: RunTrack | undefined, agentRef: string | null | undefined): RunHostMapping {
  const agentId = runAgentId(message.chatId);
  const bodies: ProtocolBody[] = previous ? [] : [joinOf(message.chatId, agentRef)];
  // A tool frame for a run not seen (mounted mid-run, or the chat's next run after a settle) is that run's first activity.
  if (!previous) bodies.push({ type: "agent.status", agentId, state: "executing", newRun: true });
  else if (previous.phase !== "executing") bodies.push({ type: "agent.status", agentId, state: "executing" });
  bodies.push({ type: "agent.tool", agentId, tool: message.name, phase: "end", ok: message.ok, mutating: message.mutating, ...(message.label ? { label: message.label } : {}), ...(message.path ? { path: message.path } : {}), ...(message.objects ? { objects: message.objects } : {}) });
  if (message.mutating && message.ok && message.path?.trim()) bodies.push({ type: "file.changed", agentId, path: message.path, tool: message.name, change: "edit" });
  return { bodies, track: { phase: "executing", running: previous?.running ?? true, asked: previous?.asked ?? false } };
}

function mapEnd(message: MessageOf<"run.settled"> | MessageOf<"run.failed">, previous: RunTrack | undefined): RunHostMapping {
  if (!previous) return { bodies: [], track: undefined };
  const agentId = runAgentId(message.chatId);
  const end: ProtocolBody = message.type === "run.failed"
    ? { type: "agent.status", agentId, state: "failed", settled: true, output: clipText(message.error) }
    : { type: "agent.status", agentId, state: "idle", settled: true };
  return { bodies: [end, ...confirmBodies(agentId, undefined, previous.asked)], track: undefined, ended: agentId };
}

/** Pure: what one relay message means, given the run's track (`undefined` for a run not seen yet), the agents a richer source reports and whom the run works as. */
export function mapRunHostMessage(message: RunHostMessage, previous: RunTrack | undefined, claimed: ReadonlySet<string>, agentRef?: string | null): RunHostMapping {
  switch (message.type) {
    case "run.sync":
      return mapSync(message, previous, agentRef);
    case "run.tool":
      // A local ACP agent's own updates report its tools (with line ranges): its relay echo adds nothing.
      return claimed.has(runAgentId(message.chatId)) ? { bodies: [], track: previous } : mapTool(message, previous, agentRef);
    case "run.settled":
    case "run.failed":
      return mapEnd(message, previous);
    default:
      return { bodies: [], track: previous };
  }
}
