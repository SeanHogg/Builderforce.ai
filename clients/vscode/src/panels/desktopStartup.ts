import * as vscode from "vscode";

/** The URL scheme of BuilderForce Desktop (`builderforce-inference/app/product.json`, `urlProtocol`). */
const DESKTOP_URI_SCHEME = "synapse";
const SETTING = "desktop.openOnStartup";

export interface DesktopStartupPorts {
  uriScheme: string;
  enabled(): boolean;
  openChat(): Promise<unknown>;
  openWorld(): Promise<void>;
  /** Puts the file that was in front before back in front; nothing when there was none. */
  restoreEditor(): Promise<void>;
  log(message: string): void;
}

/**
 * BuilderForce Desktop starts with the BuilderForce chat beside the editor and the Agent World in a tab. Another editor that
 * has the extension starts as its person left it. One that cannot open never holds back the other, and neither stops the editor
 * with a message: each has its icon and its command.
 */
export async function openOnDesktopStartup(ports: DesktopStartupPorts): Promise<void> {
  if (ports.uriScheme !== DESKTOP_URI_SCHEME || !ports.enabled()) return;
  const attempt = async (what: string, open: () => Promise<unknown>) => {
    try { await open(); } catch (error) { ports.log(`[desktop startup] ${what} did not open: ${error instanceof Error ? error.message : String(error)}`); }
  };
  await attempt("the chat", ports.openChat);
  await attempt("the Agent World", ports.openWorld);
  await attempt("the file that was in front", ports.restoreEditor);
}

/** The ports over this window. Called once, before anything opens: it remembers the file in front. */
export function desktopStartupPorts(open: Pick<DesktopStartupPorts, "openChat" | "openWorld" | "log">): DesktopStartupPorts {
  const front = vscode.window.activeTextEditor;
  return {
    ...open,
    uriScheme: vscode.env.uriScheme,
    enabled: () => vscode.workspace.getConfiguration("builderforce").get<boolean>(SETTING, true),
    restoreEditor: async () => {
      if (front) await vscode.window.showTextDocument(front.document, { viewColumn: front.viewColumn, preserveFocus: false });
    },
  };
}
