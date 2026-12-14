import * as vscode from "vscode";
import { API_KEY_RUNTIMES } from "@seanhogg/builderforce-local-inference";
import { bindLocalApiKeys } from "./localApiKeys";
import { openAgentSettings } from "../agents/openAgentSettings";
import { manageByoConnections } from "./byoConnections";
import { getApiKey } from "../gateway/gateway";

export function registerLocalConnections(ctx: vscode.ExtensionContext, refresh: () => void): void {
  const store = bindLocalApiKeys(ctx.secrets);
  const ready = store.load().then(refresh);
  async function editKey(add: boolean) {
    await ready;
    const configured = store.endpoints();
    const rows = API_KEY_RUNTIMES.filter(r => add || configured[r.id]).map(runtime => ({ label: runtime.label, runtime }));
    const picked = await vscode.window.showQuickPick(rows, { title: add ? vscode.l10n.t("Add an API key") : vscode.l10n.t("Remove an API key") });
    if (!picked) return;
    if (!add) return store.remove(picked.runtime);
    const key = await vscode.window.showInputBox({ title: picked.label, prompt: vscode.l10n.t("Enter your provider API key"), password: true, ignoreFocusOut: true });
    if (key?.trim() && !await store.add(picked.runtime, key.trim(), fetch)) {
      void vscode.window.showErrorMessage(vscode.l10n.t("The provider did not return a model list. The key was not saved."));
    }
  }
  ctx.subscriptions.push(
    ctx.secrets.onDidChange(event => { void store.changed(event.key).then(changed => { if (changed) refresh(); }); }),
    vscode.commands.registerCommand("builderforce.addApiKey", () => editKey(true)),
    vscode.commands.registerCommand("builderforce.removeApiKey", () => editKey(false)),
    vscode.commands.registerCommand("builderforce.manageByoConnections", async () => {
      if (await getApiKey(ctx.secrets)) return manageByoConnections(ctx.secrets);
      const picked = await vscode.window.showQuickPick([
        { label: vscode.l10n.t("Add an API key"), run: () => editKey(true) },
        { label: vscode.l10n.t("Remove an API key"), run: () => editKey(false) },
        { label: vscode.l10n.t("Use Kimi Code login"), run: openKimiLogin },
        { label: vscode.l10n.t("Manage installed agents"), run: openAgentSettings },
        { label: vscode.l10n.t("Sign in"), run: () => vscode.commands.executeCommand("builderforce.signIn") },
      ]);
      await picked?.run();
    }),
  );
}

export function openKimiLogin(): void {
  const terminal = vscode.window.createTerminal({ name: "Kimi Code" });
  terminal.show();
  terminal.sendText("kimi login");
}
