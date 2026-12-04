import type * as vscode from "vscode";
import { AcpAgentPool } from "../acp/acpAgentPool";
import { LocalAgentRegistry } from "./localAgentRegistry";

/** The local-agent registry and the agent processes talking for it: ONE of each per extension, shared by every surface. */
export interface LocalAgentServices {
  registry: LocalAgentRegistry;
  pool: AcpAgentPool;
}

const services = new WeakMap<vscode.ExtensionContext, LocalAgentServices>();

/** The extension's local-agent services, built on first use and disposed with the extension. */
export function localAgentServices(ctx: vscode.ExtensionContext): LocalAgentServices {
  let found = services.get(ctx);
  if (!found) {
    const registry = new LocalAgentRegistry();
    const pool = new AcpAgentPool(registry);
    ctx.subscriptions.push(registry, pool);
    found = { registry, pool };
    services.set(ctx, found);
  }
  return found;
}
