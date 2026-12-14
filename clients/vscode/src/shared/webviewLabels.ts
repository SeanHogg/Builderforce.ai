import * as vscode from "vscode";

type Message = string | readonly [string, ...string[]];

/** Build a surface's label dictionary in the editor language when that surface asks for it.
 * Entries with arguments keep the renderer's named placeholders. Brand names and literal
 * formatting templates can be supplied separately and are copied verbatim. */
export function webviewLabels(messages: Readonly<Record<string, Message>>, literals?: Readonly<Record<string, string>>) {
  return (): Record<string, string> => {
    const labels = { ...literals };
    for (const [key, message] of Object.entries(messages)) {
      labels[key] = typeof message === "string"
        ? vscode.l10n.t(message)
        : vscode.l10n.t(message[0], ...message.slice(1));
    }
    return labels;
  };
}
