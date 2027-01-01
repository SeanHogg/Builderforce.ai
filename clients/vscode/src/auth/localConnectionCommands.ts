import * as vscode from "vscode";
import { findLocalAgent } from "@builderforce/local-agent-catalog";
import { openAgentTerminal } from "./connectionsPlace";
import { bindLocalApiKeys, type LocalKeyStore } from "./localApiKeys";

/** The API keys kept on this computer, loaded and followed for as long as the extension runs. */
export function activateLocalKeys(ctx: vscode.ExtensionContext, refresh: () => void): LocalKeyStore {
  const store = bindLocalApiKeys(ctx.secrets);
  void store.load().then(refresh);
  ctx.subscriptions.push(
    ctx.secrets.onDidChange(event => { void store.changed(event.key).then(changed => { if (changed) refresh(); }); }),
  );
  return store;
}

/** Every command about a plan or a key opens the one page that manages them, signed in or not. */
export function registerConnectionCommands(openConnections: () => Promise<void>): vscode.Disposable {
  return vscode.Disposable.from(
    vscode.commands.registerCommand("builderforce.manageByoConnections", openConnections),
    vscode.commands.registerCommand("builderforce.addApiKey", openConnections),
    vscode.commands.registerCommand("builderforce.removeApiKey", openConnections),
  );
}

export function openKimiLogin(): void {
  const kimi = findLocalAgent("kimi");
  if (kimi) openAgentTerminal(kimi);
}
