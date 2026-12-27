/**
 * One top-level run's code-health stop hook (the FIX TURN, `codeHealthStop.ts`), bound to the editor: the setting, the editor's
 * session delta (`editorSessionDelta.ts`, passed in), the run's OWN baseline (`run/runBaselines.ts`, with its pre-images) when
 * it has one — else HEAD (`baselineChoice`) — and `hostLog`. The finalize hold stays the backstop.
 */

import * as vscode from "vscode";
import { ENGINEERING_STANDARDS } from "@builderforce/agent-tools";
import type { CodeHealthStopHook } from "@builderforce/agent-tools/run-delta";
import { hostLog } from "../host/hostLog";
import { runBaselineRepoOf } from "../run/runBaselines";
import { messageOf } from "../shared/messageOf";
import { baselineChoice, clampFixRounds, createCodeHealthStop, FIX_ROUNDS_SETTING, isExplicitSetting } from "./codeHealthStop";
import type { EditorSessionDelta } from "./editorSessionDelta";
import { stampOf } from "./fileStamp";

export function codeHealthStopFor(root: string | undefined, runId: string | undefined, measure: EditorSessionDelta): CodeHealthStopHook {
  const config = () => vscode.workspace.getConfiguration("builderforce", root ? vscode.Uri.file(root) : undefined);
  return createCodeHealthStop({
    root: () => root,
    maxRounds: () => clampFixRounds(config().get<number>(FIX_ROUNDS_SETTING, 2)),
    // A number the person set (any scope) is their ceiling: a consolidation task never raises it.
    get explicitRounds() { return isExplicitSetting(config().inspect<number>(FIX_ROUNDS_SETTING)); },
    stamp: (paths) => stampOf(root!, paths),
    measure: async (paths, signal, budgetMs, intent) => {
      const repo = runId ? runBaselineRepoOf(runId, root!) : undefined;
      const preimages = repo && runId ? (await import("./runDeltaHost")).preimageReaderFor(runId, repo.root) : undefined;
      return measure(root!, {
        ...baselineChoice(repo && runId ? { repo, ...(preimages ? { preimages } : {}), runId } : undefined),
        paths, signal, budgetMs, intent,
      });
    },
    onError: (error) => hostLog(`[run delta] fix turn measurement: ${messageOf(error)}`),
    standards: ENGINEERING_STANDARDS,
  });
}
