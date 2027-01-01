import { delimiter, dirname } from "node:path";
import * as vscode from "vscode";
import { findLocalAgent } from "@builderforce/local-agent-catalog";
import { connectionAccess, testProviderConnection } from "@builderforce/provider-connect";
import { normalizeApiKey } from "@seanhogg/builderforce-local-inference";
import type { LocalAgentRegistry } from "../agents/localAgentRegistry";
import * as bfApi from "../bfApi";
import { gatewayRequest } from "../gateway/gatewayRequest";
import { messageOf } from "../shared/messageOf";
import {
  CONNECTIONS_CHANGED, CONNECTIONS_HOST_MESSAGES,
  type ConnectionTestReply, type ConnectionsHostMessage, type DeviceConnections, type KeyTarget, type SaveKeyReply, type WorkspaceConnections,
} from "../panels/connectionsProtocol";
import type { WorldPanelLink, WorldPanelMessage, WorldPanelPart } from "../panels/worldPanelPart";
import { apiKeyCheckText } from "./apiKeyCheckText";
import { connectionCards, keyRuntimeOf, providerLabelOf, workspaceProviderOf } from "./connectionCards";
import { testAccountFromEditor } from "./localAccountTest";
import { canStoreAnyway, type LocalKeyStore } from "./localApiKeys";
import { connectionsNeedManager, isManagerRefusal, testRefusalText } from "./managerRefusal";
import { editorAccounts } from "./providerConnect";

export interface ConnectionsPorts {
  secrets: vscode.SecretStorage;
  keys: LocalKeyStore;
  agents: Pick<LocalAgentRegistry, "list" | "resolve" | "onDidChange">;
  /** The chat and the World read their models and accounts again. */
  refresh(): void;
}


/**
 * The host side of the World's Connections page. The page runs a plan's sign-in itself (the shared reconnect flow, with the
 * World's own token); what needs this computer or a credential is here: the keys, the installed agents, and the words for what
 * went wrong. A key comes in once to be saved and is never sent back.
 */
export class ConnectionsPlace implements WorldPanelPart {
  private readonly subscription: vscode.Disposable;

  constructor(private readonly ports: ConnectionsPorts, private readonly link: WorldPanelLink) {
    const changed = () => link.post({ type: CONNECTIONS_CHANGED });
    this.subscription = vscode.Disposable.from(
      ports.agents.onDidChange(changed),
      ports.secrets.onDidChange(({ key }) => void ports.keys.changed(key).then((ours) => { if (ours) changed(); })),
    );
  }

  dispose(): void {
    this.subscription.dispose();
  }

  async handle(msg: WorldPanelMessage): Promise<boolean> {
    const name = CONNECTIONS_HOST_MESSAGES.find((type) => type === msg.type);
    if (!name) return false;
    try {
      this.link.respond(msg.id, true, await this.handlers[name](msg));
    } catch (error) {
      // A message that expects no answer has nobody to show the reason to.
      if (msg.id === undefined) throw error;
      this.link.respond(msg.id, false, undefined, isManagerRefusal(error) ? connectionsNeedManager() : messageOf(error));
    }
    return true;
  }

  private readonly handlers: Record<ConnectionsHostMessage, (msg: WorldPanelMessage) => Promise<unknown>> = {
    "connections.device": async (): Promise<DeviceConnections> => {
      const { keys, agents } = this.ports;
      await keys.load();
      return { cards: connectionCards((id) => keys.has(id), await agents.list()) };
    },
    "connections.workspace": async (): Promise<WorkspaceConnections> => {
      const { secrets } = this.ports;
      const [providers, role] = await Promise.all([bfApi.listByoProviders(secrets), bfApi.activeWorkspaceRole(secrets)]);
      const access = connectionAccess(role);
      return {
        connections: providers.map(({ id, hasOauth, isConnected }) => ({ provider: id, via: hasOauth ? "plan" : "key", working: isConnected })),
        canManage: access.manage, canTest: access.test,
      };
    },
    "connections.saveKey": (msg) => this.saveKey(msg),
    "connections.remove": (msg) => this.remove(msg),
    "connections.test": (msg) => this.test(msg),
    "connections.planConnected": async ({ provider }) => {
      const id = workspaceProviderOf(provider);
      if (!id) return null;
      // A provider called from this computer (Kimi) gets its credential now, so the next turn needs no round trip.
      const accounts = editorAccounts(this.ports.secrets);
      if (accounts.providers.includes(id)) await accounts.store(id).resolve();
      this.ports.refresh();
      return null;
    },
    "connections.openKeyPage": async ({ provider }) => openPage(keyRuntimeOf(provider)?.keyPageUrl),
    "connections.openAgentPage": async ({ agent }) => openPage(typeof agent === "string" ? findLocalAgent(agent)?.homepage : undefined),
    "connections.signInAgent": ({ agent }) => this.signInAgent(agent),
  };

  private async saveKey({ provider, target, key, anyway }: WorldPanelMessage): Promise<SaveKeyReply> {
    if (typeof key !== "string") throw new Error(vscode.l10n.t("API key is required"));
    if (target === "workspace") {
      const id = this.workspaceProvider(provider);
      const clean = normalizeApiKey(key);
      if (!clean) return { saved: false, reason: apiKeyCheckText({ outcome: "malformed" }, providerLabelOf(id)), canSaveAnyway: false };
      if (!(await bfApi.setByoProviderKey(this.ports.secrets, id, clean))?.ok) throw new Error(vscode.l10n.t("The workspace did not save the key. Sign in again, then try once more."));
    } else {
      const runtime = keyRuntimeOf(provider);
      if (!runtime) throw new Error(vscode.l10n.t("This provider's key can be kept only in the workspace."));
      const check = await this.ports.keys.add(runtime, key, fetch, { anyway: anyway === true });
      if (!check.stored) return { saved: false, reason: apiKeyCheckText(check, providerLabelOf(String(provider))), canSaveAnyway: canStoreAnyway(check) };
    }
    this.ports.refresh();
    return { saved: true };
  }

  private async remove({ provider, target }: WorldPanelMessage): Promise<{ removed: boolean }> {
    const label = providerLabelOf(String(provider));
    const onDevice = target === "device";
    const disconnect = onDevice ? vscode.l10n.t("Remove") : vscode.l10n.t("Disconnect");
    const question = onDevice
      ? vscode.l10n.t("BuilderForce: remove the {0} API key from this computer?", label)
      : vscode.l10n.t("BuilderForce: disconnect {0}? This will remove the connection.", label);
    if (await vscode.window.showWarningMessage(question, { modal: true }, disconnect) !== disconnect) return { removed: false };
    if (onDevice) {
      const runtime = keyRuntimeOf(provider);
      if (!runtime) return { removed: false };
      await this.ports.keys.remove(runtime);
    } else {
      await bfApi.removeByoProvider(this.ports.secrets, this.workspaceProvider(provider));
    }
    this.ports.refresh();
    return { removed: true };
  }

  private async test({ provider, target }: WorldPanelMessage): Promise<ConnectionTestReply> {
    const label = providerLabelOf(String(provider));
    if ((target as KeyTarget) === "device") {
      const runtime = keyRuntimeOf(provider);
      const check = runtime && await this.ports.keys.test(runtime, fetch);
      if (!check) throw new Error(vscode.l10n.t("There is no {0} key on this computer.", label));
      return { ok: check.outcome === "ok", message: apiKeyCheckText(check, label) };
    }
    const id = this.workspaceProvider(provider);
    // An account this editor calls itself (Kimi Code) is tested from THIS machine, by the client that calls it.
    const local = await testAccountFromEditor(this.ports.secrets, id);
    if (local) return { ok: local.ok, message: local.message ?? label };
    const result = await testProviderConnection(gatewayRequest(this.ports.secrets), id);
    if (result.ok) return { ok: true, message: vscode.l10n.t("{0} works.", label) };
    return { ok: false, message: testRefusalText(result.refusal) ?? result.message ?? vscode.l10n.t("{0} did not pass the test.", label) };
  }

  /** The agent's own CLI owns its sign-in, so it runs where the person can answer it. */
  private async signInAgent(agent: unknown): Promise<null> {
    const known = typeof agent === "string" ? findLocalAgent(agent) : undefined;
    const found = known && await this.ports.agents.resolve(known.id);
    if (!known || !found) throw new Error(vscode.l10n.t("This agent is not installed on this computer."));
    openAgentTerminal(known, found.executable);
    return null;
  }

  private workspaceProvider(provider: unknown): string {
    const id = workspaceProviderOf(provider);
    if (!id) throw new Error(vscode.l10n.t("This provider's key can be kept only on this computer."));
    return id;
  }
}

async function openPage(url: string | undefined): Promise<null> {
  if (url) await vscode.env.openExternal(vscode.Uri.parse(url));
  return null;
}

/** A terminal with the agent's sign-in typed in. `executable` may be outside PATH, so its folder joins the terminal's. */
export function openAgentTerminal(agent: { label: string; detectBin: string; signInArgs: readonly string[] }, executable?: string): void {
  const path = executable ? [dirname(executable), process.env.PATH].filter(Boolean).join(delimiter) : undefined;
  const terminal = vscode.window.createTerminal({ name: agent.label, ...(path ? { env: { PATH: path } } : {}) });
  terminal.show();
  terminal.sendText([agent.detectBin, ...agent.signInArgs].join(" "));
}
