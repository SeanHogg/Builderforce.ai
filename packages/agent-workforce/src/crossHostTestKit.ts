/** Fakes shared by the cross-host workforce tests (AE-G093): a queued `FetchJson`, a PLATFORM that enforces ownership, a fake inbox, and a two-agent manifest. Test support only (it imports no test runner: the tests pass their `vi.fn`). */
import type { FetchJson } from "./fetchJson.js";
import type { WorkforceManifest } from "./org.js";
import type { InboxBatch, InboxMessage, PlatformInbox } from "./platformInbox.js";
import type { WorkforceSnapshot } from "./workforce.js";

export const snapshot = (savedAt: number): WorkforceSnapshot =>
  ({ version: 1, savedAt, events: [], knowledge: [], sources: { items: [], cursors: {} }, audit: [], ledger: {} as never, assignments: [], published: [] });

/** A fake transport answering from a queue of `{ status, body }` (then 200/null), recording each call. */
export function fakeFetch(...answers: Array<{ status: number; body?: unknown }>) {
  const calls: Array<{ path: string; init?: RequestInit }> = [];
  const fetchJson: FetchJson = async (path, init) => {
    calls.push({ path, ...(init ? { init } : {}) });
    const next = answers.shift() ?? { status: 200, body: null };
    return { status: next.status, body: next.body ?? null };
  };
  const bodyOf = (index: number) => JSON.parse(String(calls[index]!.init!.body)) as Record<string, unknown>;
  return { fetchJson, calls, bodyOf };
}

export const MANIFEST: WorkforceManifest = {
  name: "Blog",
  agents: {
    writer: { role: "writer", tools: ["bus.publish"] },
    editor: { role: "editor", tools: [], triggers: [{ event: "draft.ready" }] },
  },
  capabilities: { workforce: { autonomy: "supervised" } },
};

export const message = (seq: number, over: Partial<InboxMessage> = {}): InboxMessage =>
  ({ seq, deliveryId: `d-${seq}`, fromAgent: "writer", event: "draft.ready", summary: `draft ${seq}`, payload: { depth: 1 }, fromRunId: null, originHost: "dev-b", ...over });

/** One agent's page, as the platform answers it. */
export const batch = (agentId: string, messages: InboxMessage[], over: Partial<InboxBatch> = {}): InboxBatch =>
  ({ agentId, messages, scannedThrough: messages.length ? messages[messages.length - 1]!.seq : null, full: false, ...over });

/** The slice of a vitest mock the fakes need (so this module imports no test runner). */
export type Spy<F extends (...args: never[]) => unknown> = F & { mock: { calls: readonly unknown[] }; mockRejectedValue(error: unknown): unknown };

/** An inbox whose reads answer the given pages in order (an empty page per agent afterwards). `fn` is the test's `vi.fn`. */
export function fakeInbox(pages: InboxBatch[][], fn: <F extends (...args: never[]) => unknown>(impl: F) => Spy<F>) {
  const inbox = {
    post: fn(async (_message: Parameters<PlatformInbox["post"]>[0]) => ({ seq: 1, duplicate: false })),
    read: fn(async (agentIds: readonly string[], _limit?: number): Promise<InboxBatch[]> => pages.shift() ?? agentIds.map((id) => batch(id, []))),
    advance: fn(async (_agentId: string, _seq: number): Promise<void> => undefined),
  };
  return inbox satisfies PlatformInbox;
}

interface PlatformCheckpoint { generation: number; ownerHost: string; lastSaveId: string; snapshot: unknown }
interface PlatformMessage extends InboxMessage { createdAt: string }

/**
 * A PLATFORM that enforces what the real one does: the checkpoint's compare-and-swap (a 409 names generation, owner and last save
 * nonce), a read or cursor advance only for the checkpoint's owner (409 `not_owner`; no checkpoint, no owner), idempotent posts,
 * and a monotonic cursor clamped to the newest message. Every call is recorded as `METHOD /path`.
 */
export function fakePlatform() {
  let checkpoint: PlatformCheckpoint | null = null;
  const messages: PlatformMessage[] = [];
  const cursors = new Map<string, number>();
  const calls: string[] = [];
  const puts: Array<Record<string, unknown>> = [];
  const conflict = () => ({ status: 409, body: { error: "conflict", generation: checkpoint?.generation ?? null, ownerHost: checkpoint?.ownerHost ?? null, lastSaveId: checkpoint?.lastSaveId ?? null } });
  const notOwner = () => ({ status: 409, body: { error: "not_owner", ownerHost: checkpoint?.ownerHost ?? null } });

  const fetchJson: FetchJson = async (path, init) => {
    const url = new URL(path, "http://platform.test");
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, any>) : {};
    calls.push(`${method} ${url.pathname}`);
    if (url.pathname === "/api/workforce/checkpoint") {
      if (method === "GET") return checkpoint ? { status: 200, body: { generation: checkpoint.generation, snapshotVersion: 1, snapshot: checkpoint.snapshot } } : { status: 404, body: null };
      puts.push(body);
      const expected = body.expectedGeneration as number | null;
      if (expected === null ? checkpoint !== null : checkpoint?.generation !== expected) return conflict();
      checkpoint = { generation: (checkpoint?.generation ?? 0) + 1, ownerHost: body.ownerHost, lastSaveId: body.saveId, snapshot: body.snapshot };
      return { status: 200, body: { generation: checkpoint.generation } };
    }
    if (url.pathname === "/api/workforce/inbox" && method === "POST") {
      const existing = messages.find((m) => m.deliveryId === body.deliveryId);
      if (existing) return { status: 200, body: { seq: existing.seq, duplicate: true } };
      messages.push({ seq: messages.length + 1, deliveryId: body.deliveryId, fromAgent: body.fromAgent, event: body.event, summary: body.summary, payload: body.payload ?? null, fromRunId: null, originHost: body.originHost, createdAt: "now" });
      return { status: 201, body: { seq: messages.length, duplicate: false } };
    }
    if (url.pathname === "/api/workforce/inbox") {
      if (checkpoint?.ownerHost !== url.searchParams.get("ownerHost")) return notOwner();
      const limit = Number(url.searchParams.get("limit") ?? 50);
      const batches = (url.searchParams.get("agentIds") ?? "").split(",").filter(Boolean).map((agentId) => {
        const page = messages.filter((m) => m.seq > (cursors.get(agentId) ?? 0)).slice(0, limit);
        return batch(agentId, page, { full: page.length >= limit });
      });
      return { status: 200, body: { batches } };
    }
    if (url.pathname === "/api/workforce/inbox/cursor") {
      if (checkpoint?.ownerHost !== body.ownerHost) return notOwner();
      const next = Math.max(cursors.get(body.agentId) ?? 0, Math.min(body.seq, messages.length));
      cursors.set(body.agentId, next);
      return { status: 200, body: { seq: next } };
    }
    return { status: 404, body: null };
  };

  return {
    fetchJson, calls, puts, messages,
    cursor: (agentId: string) => cursors.get(agentId) ?? 0,
    checkpoint: () => checkpoint,
    /** Another start claims the checkpoint right now (as a competing host would). */
    takeOver(ownerHost: string) {
      checkpoint = { generation: (checkpoint?.generation ?? 0) + 1, ownerHost, lastSaveId: "takeover", snapshot: checkpoint?.snapshot ?? snapshot(0) };
    },
  };
}
