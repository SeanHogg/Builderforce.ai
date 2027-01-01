/**
 * The cross-host agent inbox on the PLATFORM (AE-G093): a client over `/api/workforce/inbox`. A host that does NOT own the
 * workforce posts the events its UI publishes here (idempotent on `deliveryId`); the host that OWNS it (the last to start: it
 * holds the checkpoint under its claim token, `ownerHost`) reads what its agents have not consumed. Any host may post; a read or
 * cursor advance by anyone but the owner is a 409 `not_owner`. A non-2xx answer THROWS ({@link PlatformCallError}); the caller
 * (the bus, `crossHostBus.ts`) reports it.
 */
import { callPlatform, type FetchJson } from "./fetchJson.js";

export interface InboxPost {
  deliveryId: string;
  fromAgent: string;
  event: string;
  summary: string;
  payload?: unknown;
  fromRunId?: string | undefined;
}

export interface InboxMessage {
  seq: number;
  deliveryId: string;
  fromAgent: string;
  event: string;
  summary: string;
  payload: unknown;
  fromRunId: string | null;
  originHost: string;
}

/** One agent's unread page: the messages past its cursor, how far the page SCANNED (null: nothing), and whether more may follow. */
export interface InboxBatch {
  agentId: string;
  messages: InboxMessage[];
  scannedThrough: number | null;
  full: boolean;
}

export interface PlatformInbox {
  post(message: InboxPost): Promise<{ seq: number; duplicate: boolean }>;
  /** ONE read for every listed agent. Owner only (409 otherwise). */
  read(agentIds: readonly string[], limit?: number): Promise<InboxBatch[]>;
  /** Move `agentId`'s cursor to `seq` (the platform never moves it back, and never past the newest message). Owner only. */
  advance(agentId: string, seq: number): Promise<void>;
}

export interface PlatformInboxOptions {
  fetchJson: FetchJson;
  applicationId: string;
  environment: string;
  /** This device's STABLE id: stamped on what it posts. */
  originHost: string;
  /** This start's claim token: the identity the platform checks as the checkpoint's owner on a read or advance. */
  ownerHost: string;
}

/** Whether a platform error is the refusal of a host that does not own the workforce (409 `not_owner`). */
export function isNotOwner(error: unknown): boolean {
  const refusal = error as { status?: unknown; body?: { error?: unknown } | null } | null;
  return refusal?.status === 409 && refusal.body?.error === "not_owner";
}

export function platformInbox(options: PlatformInboxOptions): PlatformInbox {
  const scope = { applicationId: options.applicationId, environment: options.environment };
  const call = <T>(operation: string, method: string, path: string, body?: unknown) => callPlatform<T>(options.fetchJson, `Workforce inbox ${operation}`, { method, path, body });
  return {
    post: (message) => call("post", "POST", "/api/workforce/inbox", { ...scope, ...message, originHost: options.originHost }),
    async read(agentIds, limit) {
      const query = new URLSearchParams({ ...scope, agentIds: agentIds.join(","), ownerHost: options.ownerHost, ...(limit !== undefined ? { limit: String(limit) } : {}) });
      return (await call<{ batches: InboxBatch[] }>("read", "GET", `/api/workforce/inbox?${query.toString()}`)).batches;
    },
    async advance(agentId, seq) {
      await call("advance", "PUT", "/api/workforce/inbox/cursor", { ...scope, agentId, seq, ownerHost: options.ownerHost });
    },
  };
}
