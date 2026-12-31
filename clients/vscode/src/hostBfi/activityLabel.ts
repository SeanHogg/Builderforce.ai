/** The status bar's and the log's one line for the engine that is answering: its build, how it runs, and where a model's experts are. */
import * as vscode from "vscode";
import { byteSizeText } from "../shared/byteSizeText";
import type { HostBfiActivity } from "./protocol";

/** Where a mixture-of-experts model's parts are, as of its load. */
function expertsText(experts: NonNullable<HostBfiActivity["experts"]>): string {
  if (experts.memory === "resident") return vscode.l10n.t("whole model in memory");
  // The budget is the most that may be held, not what is held now, and it can be larger than the file.
  const most = Math.min(experts.budgetBytes, experts.fileBytes);
  return vscode.l10n.t("reads model parts from disk, up to {0} of {1} in memory", byteSizeText(most), byteSizeText(experts.fileBytes));
}

export function activityLabel(frame: HostBfiActivity, source: { version: string; commit: string }): string {
  const backend = frame.backend === "cpu" ? "CPU" : "GPU";
  const engine = `BFI ${source.version} · ${source.commit.slice(0, 8)} · ${frame.native ? "N-API" : "WASM"} · ${backend}`;
  return frame.experts ? `${engine} · ${expertsText(frame.experts)}` : engine;
}
