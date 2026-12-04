/**
 * What every editor run leaves behind when it settles — ONE step for both editor
 * surfaces: the panel's host-owned runs (`brainRunHostPorts.ts` `sessionNote`) and the
 * BuilderForce chat turn (`builderforceTurn.ts`). Before this, only the panel wrote a
 * note and a code map; a run in the native chat view taught the next run nothing.
 *
 *   1. The dated `.builderforce/memory` note — awaited, because the next run's
 *      grounding (`recentActivitySection`) reads it.
 *   2. The project facts (code map + learned decisions), gated on the Memory switch in
 *      `commitRunKnowledgeIfAllowed` — NOT awaited: it is a network write (and a model
 *      completion when the run learns), and a caller holding a chat until it returns
 *      would drop a turn sent in the meantime. Its model call (made only for a COMPLETED run
 *      that changed files, or read-only investigated and answered: `opts.learn`, `run.answer`)
 *      is one more call of the chat's run, so it lands in the chat's usage ledger like every
 *      other (PRD 36).
 */

import type * as vscode from "vscode";
import { noteRunStep, withRunUsage, type LocalChatIdentity, type RunUsageLedger } from "@seanhogg/builderforce-brain-embedded";
import { rememberProjectFact } from "../bfApi";
import { getApiKey } from "../gateway/gateway";
import { resolveModelRoute, routeStream } from "../models/modelRouting";
import { appendSessionNote } from "../memory/sessionNotes";
import { stashRunKnowledge } from "../memory/sessionStash";
import { commitRunKnowledgeIfAllowed, MEMORY_COMMIT_SYSTEM, type FinishedRun } from "@builderforce/agent-run/memory";
import { readChangedExcerpt } from "../git/changedExcerpt";
import type { RunNoteOptions } from "../brain/brainRunHost";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";
import { readFailureKind } from "../platform/policyReadFailure";

/** The chat whose usage ledger the run-end model call is recorded on. */
export interface RunEndUsage {
  ledger: RunUsageLedger;
  /** The LOCAL chat. */
  chatId: number;
  runKey: number;
  /** Names the call's server chat on the wire, as the run's own turns do (PRD 36). */
  identity: Pick<LocalChatIdentity, "serverIdFor">;
  claimLearning?(runId: string, policy: string): Promise<boolean>;
}

const LEARNING_POLICY = "editor-project-knowledge-v1";

/**
 * A run-end write that reaches the platform or a model. The caller (`commitRunKnowledgeIfAllowed`) swallows
 * a failure so a finished run never fails over its memory; this REPORTS it first (offline: unreachable),
 * then rethrows to that caller. The run itself is already settled and is never shown as failed for it.
 */
async function reportedRunEndWrite<T>(what: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    hostLog(`[run end] ${what} not saved (${readFailureKind(error)}: ${messageOf(error)}); the run itself is unaffected.`);
    throw error;
  }
}

export async function recordEditorRunEnd(
  secrets: vscode.SecretStorage,
  root: string,
  sessionKey: string,
  run: FinishedRun,
  opts: RunNoteOptions,
  usage: RunEndUsage,
): Promise<void> {
  if (!root) return;
  await appendSessionNote(root, { sessionKey, activity: run.activity });
  // The project the run STARTED in, never the one selected when it settles: a run with
  // none had no project memory to recall from, so it writes no PROJECT facts (its local stash still lands).
  const projectId = opts.projectId;
  // The run's server chat rides every fact write (PRD 35 E8): its usage row is the fact's
  // origin cost, and the server applies the chat's own Memory gate to it.
  const chatMeta = async (): Promise<{ chatId?: number; sourceRunId?: string }> => {
    const id = await usage.identity.serverIdFor(usage.chatId).catch(() => undefined);
    return {
      ...(typeof id === "number" ? { chatId: id } : {}),
      ...(opts.runId ? { sourceRunId: opts.runId } : {}),
    };
  };
  // Memory off: one line on the run's trace saying so, so "0 facts written" reads as the
  // switch, not a fault. Said synchronously, before the host stops relaying the run.
  const note = (line: string): void => noteRunStep(usage.runKey, { label: "memory.commit_skipped", args: { reason: "memory-off" }, result: line });
  // A run with no project still has local memory: its map and facts go to the machine-local session stash
  // (`stashMap`), so the deps always resolve; only the PROJECT fact write needs a project.
  void commitRunKnowledgeIfAllowed(root, run, opts, async () =>
    ({
          complete: (user) => reportedRunEndWrite("learned-facts completion", async () => {
            if (opts.runId && usage.claimLearning && !await usage.claimLearning(opts.runId, LEARNING_POLICY)) return "";
            const [route, serverChatId] = await Promise.all([resolveModelRoute(secrets), usage.identity.serverIdFor(usage.chatId)]);
            const stream = withRunUsage(routeStream(route, await getApiKey(secrets)), usage.ledger, {
              chatId: usage.chatId,
              runKey: usage.runKey,
            });
            const result = await stream({
              messages: [
                { role: "system", content: MEMORY_COMMIT_SYSTEM },
                { role: "user", content: user },
              ],
              ...(route.model ? { model: route.model } : {}),
              ...(route.modelStrict !== undefined ? { modelStrict: route.modelStrict } : {}),
              ...(route.routingMode ? { routingMode: route.routingMode } : {}),
              ...(serverChatId !== undefined ? { metadata: { chatId: serverChatId } } : {}),
            });
            return result.text;
          }),
          // No project: nothing to write to the platform; the fact still counts as kept (it lands in the local stash).
          remember: (key, content) => reportedRunEndWrite("project fact", async () => (projectId == null ? true : (await rememberProjectFact(secrets, projectId, key, content, await chatMeta())).ok)),
          // The evidence the learned facts are extracted from: the editor reads the workspace, the agent may not.
          excerpt: readChangedExcerpt,
          // Short-term stash (machine-local) the next consolidation promotes to the committed long-term areas.
          stashMap: (entry) => stashRunKnowledge(root, entry),
        }),
    note,
  );
}
