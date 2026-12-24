/**
 * What a host run resolves around its loop before turn 1 — split from `brainRunHost.ts`
 * (one subsystem: the run's CONTEXT, not its lifecycle):
 *
 *   - the run's default checkout (PRD 35 E3), resolved ONCE, in parallel with the setup;
 *   - the request's context fields: the platform context + memory and the workspace's
 *     run notes (the system-prompt augmentation seam), the task context pack (E2 — always
 *     the volatile turn context, its recall hint, the files it served whole) and the BYO
 *     model preflight (E7).
 *
 * Any part failing costs that part, never the run. No `vscode` import.
 */

import type { BrainRunRequest } from "@seanhogg/builderforce-brain-embedded";
import type { BrainRunHostPorts } from "../brain/brainRunHostContract";
import { readOrDegrade, START_READ_BUDGET_MS } from "../shared/degradedRead";

/** The run's default checkout: `current()` is undefined until (and unless) it resolves. */
export interface RunRepo {
  /** Settles once the port answered (or failed) — a tool call waits for it. */
  ready: Promise<void>;
  current(): string | undefined;
}

/** Start resolving the run's default checkout now; the port bounds itself. */
export function startRunRepo(ports: Pick<BrainRunHostPorts, "defaultRepo">, input: { projectId?: number; request?: string }): RunRepo {
  let resolved: string | undefined;
  const ready = ports.defaultRepo
    ? ports.defaultRepo(input).then(
        (repo) => { resolved = repo; },
        // A failed resolve means "no default checkout": the tools run at the root.
        () => { resolved = undefined; },
      )
    : Promise.resolve();
  return { ready, current: () => resolved };
}

export interface RunContextInput {
  projectId?: number;
  /** The run's own (local) chat: its run notes are recognised as "(this chat)" in the recent-activity block. */
  chatId?: number;
  serverChatId: number | null;
  /** The user's request for this run. */
  request: string;
  /** The chat's Memory switch: off ⇒ no project facts in the pack. */
  memory: boolean;
  /** What the person attached to THIS turn (the native chat's inlined `#file` references): it rides the turn-context block, never the user's words. */
  turnContext?: string;
}

/** The ports the run's context reads — a run host's, or the native participant's subset. */
type SetupPorts = Pick<BrainRunHostPorts, "contextPack" | "modelPreflight" | "prefetch" | "recall" | "runContext" | "recentActivity">;

type RunContextFields = Pick<BrainRunRequest, "augmentSystemPrompt" | "turnContext" | "recallHint" | "servedReads" | "modelPreflight" | "prefetch" | "recall">;

/**
 * The system-prompt augmentation (the same seam the limbic block uses): the project's
 * platform context + memory, and the workspace's run notes as they are now.
 */
function augmentFor(ports: SetupPorts, projectId: number | undefined, serverChatId: number | null, chatId: number | undefined): Pick<RunContextFields, "augmentSystemPrompt"> {
  const platform = projectId != null && ports.runContext ? ports.runContext : undefined;
  const recent = ports.recentActivity;
  if (!platform && !recent) return {};
  return {
    augmentSystemPrompt: async (text: string) => {
      const parts = await Promise.all([
        // Bounded and reported: offline (or a platform that never answers) the section is simply left out.
        platform ? readOrDegrade("platform context", () => platform(projectId!, serverChatId, text), START_READ_BUDGET_MS, "", "the prompt has no platform context") : "",
        recent ? readOrDegrade("recent activity", () => recent(chatId), START_READ_BUDGET_MS, "", "the prompt has no recent-activity notes") : "",
      ]);
      return parts.filter((part) => part.trim()).join("\n\n") || undefined;
    },
  };
}

/** The request's per-run context fields. Starts the context pack now; the loop awaits it before turn 1. */
export function runContextFields(ports: SetupPorts, input: RunContextInput): RunContextFields {
  const { projectId, serverChatId } = input;
  // Settled once, so a pack that fails is never an unhandled rejection; the failure is
  // re-thrown to the loop ONCE (by `turnContext`), which keeps it on the run's trace.
  const pack = ports.contextPack
    ? ports.contextPack({ ...(projectId != null ? { projectId } : {}), ...(input.chatId != null ? { chatId: input.chatId } : {}), serverChatId, request: input.request, memory: input.memory })
        .then((value) => ({ value }), (error: unknown) => ({ error }))
    : undefined;
  const value = async () => {
    const r = await pack!;
    return "value" in r ? r.value : undefined;
  };
  const attached = input.turnContext?.trim();
  const preflight = ports.modelPreflight;
  return {
    ...augmentFor(ports, projectId, serverChatId, input.chatId),
    ...(pack || attached
      ? {
          // The pack's block, then what the person attached: ONE per-turn block the model reads as context, not as the ask.
          turnContext: async () => {
            const r = pack ? await pack : undefined;
            if (r && "error" in r) throw r.error;
            return [r?.value?.block, attached].filter((part): part is string => !!part?.trim()).join("\n\n") || undefined;
          },
        }
      : {}),
    ...(pack
      ? {
          recallHint: async () => (await value())?.recallHint,
          servedReads: async () => (await value())?.servedReads,
        }
      : {}),
    ...(preflight ? { modelPreflight: () => preflight() } : {}),
    // The PreFetch gate: "where is X defined?" adopted instead of a model call, and every
    // registry row after it.
    ...(ports.prefetch ? { prefetch: ports.prefetch } : {}),
    // The workspace's knowledge recall (OWN-G010): the agent's context hook asks it once, before turn 1.
    ...(ports.recall ? { recall: ports.recall } : {}),
  };
}
