import * as vscode from "vscode";

/** The folder the command was invoked on (explorer), else the one the person picks. */
export async function knowledgeFolder(uri: unknown, openLabel: string): Promise<vscode.Uri | undefined> {
  if (uri && uri instanceof vscode.Uri) return uri;
  const first = vscode.workspace.workspaceFolders?.[0]?.uri;
  return (await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel,
    ...(first ? { defaultUri: first } : {}),
  }))?.[0];
}
