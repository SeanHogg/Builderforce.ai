/**
 * The knowledge index's embedder in this editor: the declared chain's default link over the host's native engine (no addon ⇒
 * none: exact + lexical), and the question that fetches its file when no other path does (`embedderDownload.ts`).
 */
import * as vscode from "vscode";
import { configureHostEmbedder } from "@builderforce/agent-tools/knowledge-index";
import { formatBytes } from "@builderforce/format-bytes";
import { messageOf } from "../shared/messageOf";
import { createEmbedderDownload } from "./embedderDownload";
import { hostModelProvisioner } from "./provision";
import type { HostBfiRuntime } from "./runtime";

/** Everything is resolved per call, so the addon loads only when the index first asks. */
export function installHostEmbedder(
  hostBfi: Pick<HostBfiRuntime, "embedder" | "embeddingModelStamp" | "embeddingRevision" | "support">,
  log: (line: string) => void,
): void {
  const download = createEmbedderDownload({
    allowed: () => vscode.workspace.getConfiguration("builderforce").get<boolean>("localModels.enabled") === true,
    support: () => hostBfi.support(),
    revision: () => hostBfi.embeddingRevision(),
    ask: async (row) => {
      const yes = vscode.l10n.t("Download");
      const question = vscode.l10n.t("Download {0} ({1}) so that knowledge search on this machine also finds matches by meaning?", row.label, formatBytes(row.bytes));
      return (await vscode.window.showInformationMessage(question, yes)) === yes;
    },
    provision: (ref) => hostModelProvisioner.ensureModel(ref),
    log,
  });
  configureHostEmbedder({
    engine: () => hostBfi.embedder(),
    stamp: () => {
      const stamp = hostBfi.embeddingModelStamp();
      if (!stamp) download.missing();
      return stamp;
    },
    revision: () => hostBfi.embeddingRevision(),
    onTruncated: () => {
      const notice = vscode.l10n.t("The embedding model used only the first 1,024 tokens of a long text. The original text is unchanged.");
      log(notice);
      void Promise.resolve(vscode.window.showInformationMessage(notice)).catch((error: unknown) => log(messageOf(error)));
    },
    report: (error) => log(`[knowledge-index] embedder: ${messageOf(error)}`),
  });
}
