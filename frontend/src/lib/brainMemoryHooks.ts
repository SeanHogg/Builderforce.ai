/**
 * The Brain's memory hooks, built once for every web surface that mounts it.
 *
 * The web side panel and the VS Code webview drive the SAME run loop and had drifted:
 * the panel passed `recall` alone while only the webview had the memory-first
 * `answer`/`cacheAnswer` pair, so the same question was free in one surface and billed
 * in the other. The server tier now comes from one shared builder
 * (`projectMemoryHooks`) and this composes the on-device tier in front of it.
 *
 * The creation canvas is a caller too (PRD 51 D5), through `gatedBrainMemoryHooks`: the same
 * recall, memory-first answer and answer-cache write, behind the same memory switch.
 *
 * The tiers, nearest first:
 *   1. **On-device** — an SSM-embedded answer memory in this browser. No server in the
 *      path; see `@seanhogg/builderforce-brain-embedded`'s `onDeviceMemory` for why it
 *      replays only near-identical questions and never generates.
 *   2. **The project's server memory** — the exact-repeat Q&A cache, then (tool-less
 *      runs only) the project's Evermind SSM.
 * Recall — grounding the answer in the project's learned corpus — is the server's
 * alone: the local tier has no corpus to ground with.
 */

import {
  composeEvermindHooks,
  onDeviceMemoryHooks,
  projectMemoryHooks,
  type EvermindRunHooks,
} from '@seanhogg/builderforce-brain-embedded';
import { apiRequest } from './apiClient';
import { getOnDeviceAnswerMemory } from './semantic-cache';

/**
 * Memory hooks for a Brain bound to `projectId`, or undefined when the chat is not
 * project-scoped (nothing to recall from, nothing to contribute to).
 *
 * Every leg swallows its own failure and answers "nothing": a memory tier that can fail
 * a turn is worse than no memory tier, and the loop is written to fall through.
 */
export function projectBrainMemoryHooks(
  projectId: number | null | undefined,
  /** The chat being answered. Makes recall chat-tiered — this conversation's own
   *  memories first, the project's after. Omit for a chat with no id yet. */
  chatId?: number | null,
): EvermindRunHooks | undefined {
  if (projectId == null) return undefined;
  return composeEvermindHooks(
    // The on-device tier is capability-gated inside the loader: no WebGPU, no SSM
    // assets, no worker ⇒ null, and these hooks answer nothing.
    // Scoped to THIS project: the store is partitioned by scope, so a near-identical
    // question asked in another project cannot replay this one's answer.
    onDeviceMemoryHooks(() => getOnDeviceAnswerMemory(projectId)),
    projectMemoryHooks(projectId, apiRequest, chatId),
  );
}

/**
 * The hooks a run actually passes: `projectBrainMemoryHooks` behind the conversation's memory switch (recall AND the answer-cache
 * write that is this surface's learn). Off, or no project, ⇒ undefined: no recall, no learn. The ONE gate the web chat and the
 * canvas share, so neither re-states "memory off means no hooks".
 */
export function gatedBrainMemoryHooks(input: {
  projectId: number | null | undefined;
  chatId?: number | null;
  memoryEnabled: boolean;
}): EvermindRunHooks | undefined {
  return input.memoryEnabled ? projectBrainMemoryHooks(input.projectId, input.chatId) : undefined;
}
