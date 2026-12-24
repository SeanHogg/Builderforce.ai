/**
 * The editor's run-SETUP ports (PRD 35 E2 / E3 / E7) and the run-settle release — what
 * `brainRunHostPorts.ts` spreads into the host's ports, kept here so that module does not
 * grow with every pre-turn part:
 *
 *   - `defaultRepo`: the run's default checkout when the open folder holds several;
 *   - `contextPack`: the task context pack, built before turn 1 with no model call, with
 *     the deterministic pre-search hits appended (`contextPack/preSearchSource.ts`);
 *   - `prefetch`: the deterministic-first PreFetch port (`prefetch/vscodePrefetchPort.ts`) —
 *     "where is X defined?" answered from the symbol index, and every registry row after it;
 *   - `recall`: the workspace's knowledge recall for the run's context pack (`contextPack/editorRecallSource.ts`);
 *   - `modelPreflight`: the BYO health check, said on the banner before any work;
 *   - `settleRun`: a settled run's background shell jobs are killed (`localShellJobs.ts`).
 */

import type * as vscode from "vscode";
import type { BrainRunHostPorts } from "../brain/brainRunHostContract";
import { runGit } from "../git/gitApi";
import { parseRemoteUrl } from "../git/gitContext";
import { isCheckout, listCheckouts } from "../workspace/workspaceCheckouts";
import { resolveRunDefaultRepo } from "./runDefaultRepo";
import { listProjectRepositories } from "../project/projectRepositories";
import { CONTEXT_PREFETCH_BUDGET_MS } from "@builderforce/agent-tools/prefetch";
import { buildContextPack } from "../contextPack/buildContextPack";
import { preSearchOnce, withPreSearch } from "../contextPack/preSearchSource";
import { editorRecallSource } from "../contextPack/editorRecallSource";
import type { CalibrationMemento } from "../prefetch/vscodePrefetchPort";
import type { LocalModelsConfig } from "../models/localModels";
import { editorPrefetchPort } from "../prefetch/editorPrefetchPort";
import { editorKnowledgeRowsHost } from "../knowledge/knowledgeRows";
import { requestSymbolLookup } from "../contextPack/requestSymbols";
import { workspaceSymbolIndex } from "../workspace/workspaceSymbols";
import { byoPreflight } from "../contextPack/byoPreflight";
import { killRunJobs } from "../tools/localShellJobs";
import { logLine } from "../diagnostics/errorReporter";
import { messageOf } from "../shared/messageOf";
import { boundedTouchedPaths, type ChatTouchedPathsReader } from "./runChatTouchedPaths";

export function editorRunSetupPorts(
  secrets: vscode.SecretStorage,
  workspaceRoot: () => string,
  globalState: CalibrationMemento,
  localModels?: () => LocalModelsConfig,
  /** The person's own words, when the turn carries more than them (a `#file` reference inlined into it). */
  ownWords?: string,
  /** The files this chat's own runs changed (`runChatTouchedPaths.ts`); absent ⇒ every dirty file reads as pre-existing. */
  chatTouchedPaths?: ChatTouchedPathsReader,
): Required<Pick<BrainRunHostPorts, "defaultRepo" | "contextPack" | "prefetch" | "recall" | "modelPreflight" | "settleRun">> {
  return {
    defaultRepo: (input) => resolveRunDefaultRepo({
      root: workspaceRoot(),
      isCheckout,
      listCheckouts,
      originUrl: (dir) => runGit(dir, "remote get-url origin"),
      parseRemote: parseRemoteUrl,
      projectRepos: (projectId) => listProjectRepositories(secrets, projectId),
    }, input),
    contextPack: (input) => {
      const root = workspaceRoot();
      // ONE look-up of the request's symbols per run, read by the pack's areas and the hits.
      const symbols = root ? requestSymbolLookup(workspaceSymbolIndex(root, "snapshot")) : undefined;
      const { chatId, ...packInput } = input;
      const pack = (async () => {
        // ONE deadline budget for the touched-paths read AND the pack: the pack gets what the read left, never a fresh full deadline.
        const startedAt = Date.now();
        const touched = chatTouchedPaths ? await boundedTouchedPaths(chatTouchedPaths, chatId, CONTEXT_PREFETCH_BUDGET_MS, logLine) : undefined;
        const remainingMs = Math.max(0, CONTEXT_PREFETCH_BUDGET_MS -(Date.now() - startedAt));
        return buildContextPack(secrets, { root, ...packInput, ...(symbols ? { symbols } : {}), ...(touched ? { chatTouchedPaths: touched } : {}) }, remainingMs);
      })();
      return withPreSearch(
        pack,
        preSearchOnce(root, input.request, CONTEXT_PREFETCH_BUDGET_MS, symbols ? { symbols } : {}),
      );
    },
    prefetch: editorPrefetchPort(workspaceRoot, globalState, {
      knowledge: editorKnowledgeRowsHost(),
      ...(localModels ? { localModels } : {}),
      ...(ownWords !== undefined ? { ownWords } : {}),
    }),
    recall: editorRecallSource(workspaceRoot, { report: (e: unknown) => logLine(`[recall] knowledge recall failed: ${messageOf(e)}`) }),
    modelPreflight: () => byoPreflight(secrets),
    settleRun: (runKey) => {
      void killRunJobs(runKey).catch((e: unknown) => logLine(`[run ${runKey}] background jobs not all stopped: ${messageOf(e)}`));
    },
  };
}
