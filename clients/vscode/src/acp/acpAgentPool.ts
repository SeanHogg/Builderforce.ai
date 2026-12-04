import * as vscode from "vscode";
import type { SessionUpdate } from "@agentclientprotocol/sdk";
import type { LocalAgentDefinition, ResolvedLocalAgent } from "../agents/localAgentTypes";
import { AcpRuntimeClient, type AcpPermissionHandler, type AcpTurnInput } from "./acpRuntimeClient";
import { AgentUnavailableError } from "./acpErrors";
import { modalPermissions } from "./modalPermissions";

/** What the pool asks of the agent registry (`agents/localAgentRegistry.ts`). */
export interface AgentLauncher {
  resolve(id: string): Promise<ResolvedLocalAgent | undefined>;
  unavailableDetail(id: string): Promise<string | undefined>;
  definition(id: string): Promise<LocalAgentDefinition | undefined>;
}

/**
 * ONE {@link AcpRuntimeClient} per local agent per workspace folder, created on first use and disposed together: the native chat
 * participant and the webview's chats talk to the same agent process, so a second chat never starts a second Claude Code.
 */
export class AcpAgentPool implements vscode.Disposable {
  private readonly clients = new Map<string, AcpRuntimeClient>();

  /** `permissions` answers an approval when the turn brought no handler of its own: the editor's modal. */
  constructor(
    private readonly agents: AgentLauncher,
    private readonly permissions: AcpPermissionHandler = modalPermissions,
  ) {}

  /** The client of an agent in a folder. */
  clientFor(agentId: string, cwd: string): AcpRuntimeClient {
    const key = `${agentId}\u0000${cwd}`;
    let client = this.clients.get(key);
    if (!client) {
      client = new AcpRuntimeClient(() => this.launch(agentId), cwd, this.permissions);
      this.clients.set(key, client);
    }
    return client;
  }

  /** Run one turn on an agent, writing its session updates to `write`. */
  runTurn(agentId: string, cwd: string, input: AcpTurnInput, write: (update: SessionUpdate) => void): ReturnType<AcpRuntimeClient["runTurn"]> {
    return this.clientFor(agentId, cwd).runTurn(input, write);
  }

  dispose(): void {
    for (const client of this.clients.values()) client.dispose();
    this.clients.clear();
  }

  private async launch(agentId: string): Promise<ResolvedLocalAgent> {
    const resolved = await this.agents.resolve(agentId);
    if (resolved) return resolved;
    const definition = await this.agents.definition(agentId);
    const detail = await this.agents.unavailableDetail(agentId);
    const label = definition?.label ?? agentId;
    throw new AgentUnavailableError(
      agentId,
      label,
      definition?.launch.command ?? agentId,
      detail ? vscode.l10n.t("The {0} agent is not available: {1}", label, detail) : vscode.l10n.t("There is no local agent named {0}.", agentId),
    );
  }
}
