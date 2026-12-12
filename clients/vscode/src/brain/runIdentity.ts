/**
 * The run's chat identity bind, bounded (PRD 36). Split out of `brainRunHost.ts`.
 */
import { readOrDegrade } from "../shared/degradedRead";
import type { PlatformChatIdentity } from "../platform/platformTools";
import type { RunSpec } from "../child/childRunHost";

/**
 * What a run's tool catalog is built from (`BrainRunHostPorts.tools`): the chat's Memory switch (it gates the memory TOOLS as well as
 * the loop's recall), the audit, the bound chat identity, and the model the run was started on (the Agent Flow's local-model rule reads it).
 */
export function toolCatalogOpts(
  p: Pick<RunSpec, "evermind" | "model" | "audit">,
  chatId: number,
  identity: { serverChatId: number | null; clientChatId?: string } | undefined,
): { memory: boolean; audit?: { auditId: string; runId: string }; chatIdentity?: PlatformChatIdentity; ownerModel?: string } {
  return {
    memory: p.evermind,
    ...(p.model ? { ownerModel: p.model } : {}),
    ...(p.audit ? { audit: p.audit } : {}),
    ...(identity ? { chatIdentity: { localChatId: chatId, serverChatId: identity.serverChatId, ...(identity.clientChatId ? { clientChatId: identity.clientChatId } : {}) } } : {}),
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
  bind: (() => Promise<{ serverChatId: number | null; clientChatId?: string }>) | undefined,
  timeoutMs: number,
): Promise<{ serverChatId: number | null; clientChatId?: string } | undefined> {
  if (!bind) return undefined;
  return readOrDegrade("chat identity bind", bind, timeoutMs, undefined, "the run uses the unbound local chat id");
}
