/**
 * Where a panel's run verbs go: a chat the local-agent runner owns (a local ACP agent answering in it) is handled by that runner,
 * every other chat by the Brain run host. ONE place decides, so the surface carries a single delegation line per verb and a new
 * verb cannot be routed to one runner and forgotten for the other. No `vscode` import: the surface supplies `inline` (attachment ingress).
 */

import { stopIntent } from "@builderforce/agent-tools/run-guards";
import type { ChatInputAttachment } from "@seanhogg/builderforce-brain-embedded";
import type { BrainRunHost } from "../brain/brainRunHostContract";
import type { WebviewRunStart } from "../brain/brainRunHostProtocol";
import { steerFromMessage, steerTextOf, type SteerMessage } from "../run/steerMessage";
import type { LocalAgentRuns } from "./localAgentWebviewRun";

/** The two runners a verb can reach. */
export interface RunVerbTargets {
  runHost?: BrainRunHost;
  localAgentRuns?: LocalAgentRuns;
}

type Inline = (text: string, files: ChatInputAttachment[] | undefined) => string;

/**
 * Every turn opens through the run host's ONE gated door; the run's executor (the kernel, or the local ACP agent the turn
 * names) is chosen behind it (`run/runExecutor.ts`), so a local-agent turn gets the run id, journal and change set too.
 */
export function routeRunStart(run: WebviewRunStart | undefined, targets: RunVerbTargets): void {
  // Only the host's child spawner may supply a RunSpec.child to the gate.
  if (!run || typeof run.chatId !== "number" || "child" in run) return;
  void targets.runHost?.start(run);
}

/**
 * Stop reaches EVERY runner live in the chat: a chat whose local agent is answering may still hold Brain sub-agents (and a
 * Stop held by the gate for a start on its way). Telling only the local runner left the Brain host's work running.
 */
export function routeRunStop(chatId: unknown, targets: RunVerbTargets): void {
  if (typeof chatId !== "number") return;
  targets.runHost?.stop(chatId);
  targets.localAgentRuns?.stop(chatId);
}

/**
 * Pause / Resume reaches the Brain run host: only a kernel run can be held at a step boundary. A local ACP agent's turn is not
 * one (its cell offers no Pause), and the host's pause holds the chat's Brain sub-agents with their owner.
 */
export function routeRunPause(chatId: unknown, paused: boolean, targets: RunVerbTargets): void {
  if (typeof chatId !== "number") return;
  if (paused) targets.runHost?.pause(chatId);
  else targets.runHost?.resume(chatId);
}

export function routeRunConfirm(chatId: unknown, ok: boolean, targets: RunVerbTargets): void {
  if (typeof chatId === "number" && !targets.localAgentRuns?.confirm(chatId, ok)) targets.runHost?.confirm(chatId, ok);
}

/**
 * The Auto switch is a fact about the chat's whole tree, so BOTH runners hear it: the local-agent runner answers its own paused
 * request, and the Brain host still reaches the Brain sub-agents a local-agent chat's tree holds (and remembers the word).
 */
export function routeRunAutoApprove(chatId: unknown, on: boolean, targets: RunVerbTargets): void {
  if (typeof chatId !== "number") return;
  targets.localAgentRuns?.setAutoApprove(chatId, on);
  targets.runHost?.setAutoApprove(chatId, on);
}

/** A local ACP agent takes no mid-turn words: its chat's steer is queued as the next prompt and never reaches the Brain run host. */
export function routeRunSteer(msg: Omit<SteerMessage, "chatId"> & { chatId?: unknown }, targets: RunVerbTargets, inline: Inline): void {
  if (typeof msg.chatId !== "number") return;
  const message: SteerMessage = { ...msg, chatId: msg.chatId };
  if (targets.localAgentRuns?.owns(msg.chatId)) {
    const turns = Array.isArray(message.turns) ? message.turns : [message];
    if (turns.some(turn => typeof turn?.text === "string" && stopIntent(turn.text))) routeRunStop(msg.chatId, targets);
    else targets.localAgentRuns.steer(msg.chatId, steerTextOf(message, inline));
  }
  else steerFromMessage(targets.runHost, message, inline);
}
