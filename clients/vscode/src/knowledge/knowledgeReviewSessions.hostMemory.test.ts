import { afterEach, describe, expect, it, vi } from "vitest";
import type { KnowledgeFiles } from "@builderforce/agent-tools/knowledge";
import type { IngestManifest } from "@seanhogg/builderforce-memory/ingest";
import type { ReviewReport } from "@seanhogg/builderforce-memory/knowledge";
import type { KnowledgeEvent } from "./knowledgeProtocol";

const root = { rootId: "ws", rootPath: "/ws", folderPath: "/ws", rel: "", title: "ws" };
const MB = 1048576;

vi.mock("vscode", () => ({
  l10n: { t: (m: string, ...args: unknown[]) => m.replace(/\{(\d+)\}/g, (_x, i: string) => String(args[Number(i)])) },
  window: {}, Uri: {},
}));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn(), reportExtensionError: vi.fn() }));
const held = vi.hoisted(() => ({ reviewing: new Map<string, number>() }));
vi.mock("./knowledgeReplica", () => ({
  replicaStatusOf: vi.fn(async () => undefined),
  isRootReviewing: (id: string) => (held.reviewing.get(id) ?? 0) > 0,
  duringReview: async (_id: string, _files: unknown, _pump: unknown, run: () => Promise<unknown>) => run(),
}));
const memento = vi.hoisted(() => {
  const store = new Map<string, unknown>();
  return { api: { get: (k: string) => store.get(k), update: async (k: string, v: unknown) => { store.set(k, v); } } };
});
vi.mock("./knowledgeSyncStatus", () => ({ reviewRecords: new Map(), hostMemento: () => memento.api }));
vi.mock("./knowledgeRoots", () => ({ rootById: (id: string) => (id === "ws" ? root : undefined), rootForPath: () => root }));
const reviewRootMock = vi.fn();
vi.mock("./knowledgeService", () => ({ log: vi.fn(), reviewRoot: (...args: unknown[]) => reviewRootMock(...args), workspaceFolders: () => [{ path: "/ws" }], loadGraph: vi.fn(async () => undefined) }));

const { KnowledgeReviewSessions } = await import("./knowledgeReviewSessions");
const { resetHostHeapBudget, setHostHeapBudget, useHostHeapReader } = await import("./hostHeapBudget");
const { logLine } = await import("../diagnostics/errorReporter");

const REPORT = { rootId: "ws", extracted: 1, judged: 0, extractErrors: 0, failures: [], aborted: false, durationMs: 5 } as unknown as ReviewReport;

function memoryFiles(): KnowledgeFiles {
  const data = new Map<string, string>();
  return {
    read: async (n) => data.get(n),
    write: async (n, t) => { data.set(n, t); },
    rename: async (from, to) => { data.set(to, data.get(from)!); data.delete(from); },
    remove: async (n) => { data.delete(n); },
    list: async (folder) => [...data.keys()].filter((k) => k.startsWith(`${folder}/`)).map((k) => k.slice(folder.length + 1)),
  };
}

function rig() {
  const manifest: IngestManifest = { get: async () => undefined, set: async () => undefined, delete: async () => undefined } as unknown as IngestManifest;
  const run = vi.fn(async () => REPORT);
  const review = {
    open: { root, files: memoryFiles(), manifest, pump: undefined },
    plan: vi.fn(async () => ({ plan: { rootId: "ws", files: 1, byPack: {}, unchanged: 0, changed: [], removed: [], skipped: [], estimatedModelCalls: 0, force: false }, files: [] })),
    run,
  };
  reviewRootMock.mockReturnValue(review);
  const posted: KnowledgeEvent[] = [];
  const sessions = new KnowledgeReviewSessions({} as never, (e) => posted.push(e), "test build");
  const planned = async () => {
    sessions.planOver({ rootId: "ws" }, "s1");
    await vi.waitFor(() => expect(posted.some((e) => e.type === "planned")).toBe(true));
    const { reply } = posted.find((e) => e.type === "planned") as Extract<KnowledgeEvent, { type: "planned" }>;
    if (!("reviewId" in reply)) throw new Error("the plan was cancelled");
    return reply.reviewId;
  };
  return { sessions, posted, run, planned };
}

afterEach(() => { resetHostHeapBudget(); vi.clearAllMocks(); });

describe("the review start's heap gate", () => {
  it("regression: a review is refused with host_memory_low, through the failure path, when the budget is 200 MB and the heap is over it", async () => {
    const { sessions, posted, run, planned } = rig();
    const reviewId = await planned();
    setHostHeapBudget(200 * MB);
    useHostHeapReader(() => 900 * MB);

    expect(sessions.start(reviewId)).toBe(true); // the view hears the failure on the review's stream
    await vi.waitFor(() => expect(posted.some((e) => e.type === "failed")).toBe(true));

    const failed = posted.find((e) => e.type === "failed") as Extract<KnowledgeEvent, { type: "failed" }>;
    expect(failed.stream).toBe(reviewId);
    expect(failed.code).toBe("host_memory_low");
    // regression: one byte format everywhere (2026-12-16)
    expect(failed.error).toContain("900.0 MB in use of 200.0 MB allowed");
    expect(run).not.toHaveBeenCalled();
    // The same log the other review failures write.
    expect(vi.mocked(logLine).mock.calls.map((c) => String(c[0])).join("\n")).toContain("code: host_memory_low");
    expect(posted.some((e) => e.type === "done" || e.type === "progress")).toBe(false);
  });

  it("starts the review when the heap is under the budget", async () => {
    const { sessions, run, planned, posted } = rig();
    const reviewId = await planned();
    useHostHeapReader(() => 100 * MB);
    expect(sessions.start(reviewId)).toBe(true);
    await vi.waitFor(() => expect(posted.some((e) => e.type === "done")).toBe(true));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("regression: an unattended (scheduled) review the gate refuses ends as failed and never runs", async () => {
    const { sessions, run } = rig();
    setHostHeapBudget(200 * MB);
    useHostHeapReader(() => 900 * MB);
    await expect(sessions.runUnattended("ws", true)).resolves.toBe("failed");
    expect(run).not.toHaveBeenCalled();
  });
});
