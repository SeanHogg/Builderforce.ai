import * as vscode from "vscode";
import type { WorldRowMark } from "./protocol";

/** The state icons the lists use, as the mark the World draws beside the row. Every other icon is decoration and is left out. */
const MARKS: Readonly<Record<string, { tone: WorldRowMark["tone"]; label: string }>> = {
  "loading~spin": { tone: "running", label: "Running" },
  sync: { tone: "running", label: "Syncing" },
  broadcast: { tone: "running", label: "Live" },
  "comment-unresolved": { tone: "waiting", label: "Waiting on your answer" },
  warning: { tone: "waiting", label: "Needs attention" },
  error: { tone: "failed", label: "Problem" },
  pass: { tone: "done", label: "Passed" },
  "pass-filled": { tone: "done", label: "Done" },
  check: { tone: "done", label: "Done" },
};

/** A row's state (a dot that also has words) or its people (an avatar picture). */
export function rowMark(icon: vscode.TreeItem["iconPath"]): WorldRowMark | undefined {
  if (!icon || typeof icon === "string") return undefined;
  if ("scheme" in icon) return icon.scheme === "data" ? { tone: "people", label: "", image: icon.toString(true) } : undefined;
  if (!("id" in icon) || !Object.hasOwn(MARKS, icon.id)) return undefined;
  const { tone, label } = MARKS[icon.id]!;
  return { tone, label: vscode.l10n.t(label) };
}
