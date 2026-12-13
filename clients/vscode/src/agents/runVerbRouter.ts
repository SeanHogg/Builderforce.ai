/**
 * Where a panel's run verbs go: a chat the local-agent runner owns (a local ACP agent answering in it) is handled by that runner,
 * every other chat by the Brain run host. ONE place decides, so the surface carries a single delegation line per verb and a new
 * verb cannot be routed to one runner and forgotten for the other. No `vscode` import: the surface supplies `inline` (attachment ingress).
 */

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

/** A turn the composer routed to a local ACP agent runs through it; every other turn is the Brain loop's. */
export function routeRunStart(run: WebviewRunStart | undefined, targets: RunVerbTargets): void {
  if (!run || typeof run.chatId !== "number") return;
  if (run.localAgent && targets.localAgentRuns) void targets.localAgentRuns.start(run);
  else void targets.runHost?.start(run);
}

export function routeRunStop(chatId: unknown, targets: RunVerbTargets): void {
  if (typeof chatId === "number" && !targets.localAgentRuns?.stop(chatId)) targets.runHost?.stop(chatId);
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
  if (targets.localAgentRuns?.owns(msg.chatId)) targets.localAgentRuns.steer(msg.chatId, steerTextOf(message, inline));
  else steerFromMessage(targets.runHost, message, inline);
}
