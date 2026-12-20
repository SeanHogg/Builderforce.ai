/**
 * The run's chat identity bind, bounded (PRD 36). Split out of `brainRunHost.ts`.
 */
import type { LocalChatIdentity } from "@seanhogg/builderforce-brain-embedded";
import { readOrDegrade, START_READ_BUDGET_MS } from "../shared/degradedRead";
import type { PlatformChatIdentity } from "../platform/platformTools";
import type { RunSpec } from "../child/childRunHost";

export interface RunIdentity {
  serverChatId: number | null;
  clientChatId?: string;
  /** A new chat can be used locally while its first server mapping is created. */
  binding?: Promise<number | undefined>;
}

/** Read existing mappings locally. Only a tool addressing the chat must wait for a new mapping. */
export async function localRunIdentity(
  chats: Pick<LocalChatIdentity, "bind" | "serverIdFor" | "clientIdFor">,
  chatId: number,
  timeoutMs = CHAT_IDENTITY_TIMEOUT_MS,
): Promise<RunIdentity> {
  // A missing mapping must be explicit. Omitting the identity would let the
  // kernel treat this machine's view key as a server chat id.
  const snapshot = await readOrDegrade("local chat identity",
    () => Promise.all([chats.serverIdFor(chatId), chats.clientIdFor(chatId)]),
    START_READ_BUDGET_MS, undefined, "the run uses the unbound local chat id");
  if (!snapshot) return { serverChatId: null };
  const [serverId, clientId] = snapshot;
  const identity: RunIdentity = { serverChatId: serverId ?? null, ...(clientId ? { clientChatId: clientId } : {}) };
  if (serverId == null && clientId) {
    identity.binding = readOrDegrade("chat identity bind", () => chats.bind(chatId), timeoutMs, undefined,
      "the run uses the unbound local chat id").then(id => {
      identity.serverChatId = id ?? null;
      return id;
    });
  }
  return identity;
}

/** The catalog can start before even the local reads finish. Keep the getters live through dispatch. */
export function catalogIdentity(chatId: number, ready: Promise<RunIdentity | undefined>): PlatformChatIdentity {
  let current: RunIdentity | undefined;
  const loaded = ready.then(identity => { current = identity; });
  return {
    localChatId: chatId,
    get serverChatId() { return current?.serverChatId ?? null; },
    get clientChatId() { return current?.clientChatId; },
    async serverChatIdNow() {
      await loaded;
      return current?.serverChatId ?? current?.binding;
    },
  };
}

/**
 * What a run's tool catalog is built from (`BrainRunHostPorts.tools`): the chat's Memory switch (it gates the memory TOOLS as well as
 * the loop's recall), the audit, the bound chat identity, and the model the run was started on (the Agent Flow's local-model rule reads it).
 */
export function toolCatalogOpts(
  p: Pick<RunSpec, "evermind" | "model" | "audit">,
  identity: PlatformChatIdentity | undefined,
): { memory: boolean; audit?: { auditId: string; runId: string }; chatIdentity?: PlatformChatIdentity; ownerModel?: string } {
  return {
    memory: p.evermind,
    ...(p.model ? { ownerModel: p.model } : {}),
    ...(p.audit ? { audit: p.audit } : {}),
    ...(identity ? { chatIdentity: identity } : {}),
  };
}

/**
 * PRD 36: the default upper bound (ms) on the identity bind a run awaits before turn 1.
 * The bind reaches over the network (`chatIdentity`); a slow or unreachable endpoint
 * must degrade the run to the UNBOUND identity (local path), never hold it.
 */
export const CHAT_IDENTITY_TIMEOUT_MS = 5_000;

/**
 * The identity bind, bounded. Resolves to the bound identity when the bind lands in
 * time; on a timeout OR a rejected bind (the same shape a dead endpoint reports) it
 * resolves to `undefined` = UNBOUND, so the run proceeds on the local chat id instead
 * of hanging. Never rejects — a bind failure is a degradation, not a run failure.
 */
export async function bindIdentityWithin(
  bind: (() => Promise<RunIdentity>) | undefined,
  timeoutMs: number,
): Promise<RunIdentity | undefined> {
  if (!bind) return undefined;
  return readOrDegrade("chat identity bind", bind, timeoutMs, undefined, "the run uses the unbound local chat id");
}
