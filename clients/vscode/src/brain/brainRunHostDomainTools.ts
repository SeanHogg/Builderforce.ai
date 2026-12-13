/**
 * The host-owned Brain run's LOCAL DOMAIN TOOLS: the project and ticket tools routed to this device's
 * store (`installLocalDomainTools`), and the run chat's latest user message the chat guard reads.
 * Split out of `brainRunHostPorts.ts`, which assembles the run host and meets `vscode` for everything else.
 */

import type * as vscode from "vscode";
import type { BrainPersistenceAdapter, LocalChatIdentity } from "@seanhogg/builderforce-brain-embedded";
import type { LocalFirstStore } from "@builderforce/local-first";
import { activeEntityScope } from "../auth/chatAccount";
import { readLocalDeviceId } from "../localFirst/localDeviceId";
import { installLocalDomainTools, type DomainToolRequest } from "../tools/installLocalDomainTools";
import { routeToLocalDomainTools } from "../tools/localDomainToolRouting";
import { ticketServerIdLookup } from "../tickets/localTicketIdBridge";
import { localChatTicketScope } from "../tickets/localTicketScope";
import { platformCapabilityAllows } from "../platform/platformPolicy";
import type { PlatformChatIdentity } from "../platform/platformTools";
import type { ToolDef } from "../tools/fileTools";

/**
 * Bind the adapter to this host's store. Idempotent, and LAZY on purpose:
 * `localBrainApplication` mints the device id and only then persists it, so at
 * host-construction time a fresh install has none yet and an eager bind would
 * throw `local_device_id_required` and take the whole extension host down.
 * By the time a tool request is dispatched the id is durable.
 */
function installHostDomainTools(ctx: vscode.ExtensionContext, store: LocalFirstStore): void {
  const deviceId = readLocalDeviceId(ctx.globalState);
  if (deviceId.length === 0) return;
  installLocalDomainTools(ctx, { localFirstStore: store, localDeviceId: deviceId, scope: activeEntityScope });
}

/**
 * The ONE call on the tool-dispatch path. It writes the local repository and queues
 * the store's sync event; it never reaches bfApi.
 */
function runInstalledDomainTool(ctx: vscode.ExtensionContext, request: DomainToolRequest) {
  return installLocalDomainTools(ctx).execute(request);
}

/**
 * Project and ticket tools are the installed adapter ALWAYS — signed in or not, sync
 * granted or not (`localDomainToolRouting.ts` says why): the write lands on this
 * device and the batched sync carries it to the account. `chat` is the run's chat: its
 * client id is stamped onto a created ticket, and it scopes the ticket reads (this
 * device's unsynced tickets included) and status changes (its own tickets only).
 */
export function routeDomainToolsLocal(
  ctx: vscode.ExtensionContext,
  store: LocalFirstStore,
  identity: LocalChatIdentity,
  messages: Pick<BrainPersistenceAdapter, "getMessages">,
  tools: readonly ToolDef[],
  chat?: PlatformChatIdentity,
): readonly ToolDef[] {
  installHostDomainTools(ctx, store);
  return routeToLocalDomainTools(
    tools,
    (request) => runInstalledDomainTool(ctx, request),
    chat?.clientChatId,
    // Ids resolve in the active account only (a SyncId is per tenant), read at call time.
    ticketServerIdLookup(store, activeEntityScope),
    localChatTicketScope(store, identity, chat, activeEntityScope),
    {
      // Read at call time: the mode (and with it sync) can change while the run is going.
      syncOn: () => platformCapabilityAllows("synchronize"),
      latestUserText: () => latestUserText(messages, chat?.localChatId),
    },
  );
}

/** The newest rows read for the person's latest message; the whole transcript only when a long run buried it. */
const LATEST_USER_TAIL = 40;

const lastUserRow = (rows: readonly { role: string; content: string }[]): string | undefined => {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = rows[i]!;
    if (row.role === "user") return row.content;
  }
  return undefined;
};

/**
 * The person's latest message in the run's chat — read at call time, so a steer counts. Asked
 * only when the chat guard would refuse a write, and from the transcript's tail.
 */
export async function latestUserText(messages: Pick<BrainPersistenceAdapter, "getMessages">, localChatId: unknown): Promise<string | undefined> {
  const chatId = Number(localChatId);
  if (!Number.isInteger(chatId)) return undefined;
  const tail = await messages.getMessages(chatId, LATEST_USER_TAIL);
  const found = lastUserRow(tail);
  if (found !== undefined || tail.length < LATEST_USER_TAIL) return found;
  return lastUserRow(await messages.getMessages(chatId));
}
