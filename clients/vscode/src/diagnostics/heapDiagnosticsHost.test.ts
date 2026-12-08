import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<unknown>>(),
  configListeners: [] as Array<(e: { affectsConfiguration: (k: string) => boolean }) => void>,
  setting: undefined as unknown,
  info: vi.fn(),
  append: vi.fn(),
}));

vi.mock("vscode", () => ({
  l10n: { t: (m: string, ...a: unknown[]) => m.replace(/\{(\d+)\}/g, (_x, i: string) => String(a[Number(i)])) },
  commands: { registerCommand: (id: string, fn: () => Promise<unknown>) => { h.commands.set(id, fn); return { dispose: () => h.commands.delete(id) }; } },
  window: { showInformationMessage: h.info },
  workspace: {
    getConfiguration: () => ({ get: () => h.setting }),
    onDidChangeConfiguration: (cb: (e: { affectsConfiguration: (k: string) => boolean }) => void) => { h.configListeners.push(cb); return { dispose: () => undefined }; },
  },
}));
vi.mock("./errorReporter", () => ({ logLine: vi.fn(), reportExtensionError: vi.fn() }));
vi.mock("../knowledge/knowledgeRollingLog", () => ({ knowledgeLogFile: () => "f", sharedRollingLog: () => ({ append: h.append, tail: async () => [] }) }));
vi.mock("./heapSnapshots", async (orig) => ({
  ...(await orig<typeof import("./heapSnapshots")>()),
  installNearLimitSnapshot: () => true,
  writeSnapshot: vi.fn(async () => "/storage/heap/host-1.heapsnapshot"),
}));

const { budgetBytesOfSetting, registerHeapDiagnostics, WRITE_HEAP_SNAPSHOT_COMMAND, HOST_HEAP_BUDGET_SETTING } = await import("./heapDiagnosticsHost");
const { admitHeavy, hostHeapBudget, resetHostHeapBudget } = await import("../knowledge/hostHeapBudget");

const MB = 1048576;
const context = () => ({ globalStorageUri: { fsPath: "/storage" }, subscriptions: [] as Array<{ dispose(): unknown }> }) as never;

beforeEach(() => { h.commands.clear(); h.configListeners.length = 0; h.setting = undefined; h.info.mockClear(); });
afterEach(() => { resetHostHeapBudget(); });

describe("budgetBytesOfSetting", () => {
  it("is the MB value in bytes for a positive number, and the gate's default (undefined) for anything else", () => {
    expect(budgetBytesOfSetting(1600)).toBe(1600 * MB);
    for (const bad of [0, -5, "1600", null, undefined, Number.NaN]) expect(budgetBytesOfSetting(bad)).toBeUndefined();
  });
});

describe("registerHeapDiagnostics", () => {
  it("applies builderforce.knowledge.hostHeapBudgetMB at activation and again when it changes", () => {
    h.setting = 1200;
    const ctx = context();
    registerHeapDiagnostics(ctx);
    expect(hostHeapBudget()).toBe(1200 * MB);
    h.setting = 1800;
    h.configListeners[0]!({ affectsConfiguration: (k) => k === `${HOST_HEAP_BUDGET_SETTING.section}.${HOST_HEAP_BUDGET_SETTING.key}` });
    expect(hostHeapBudget()).toBe(1800 * MB);
    // Another setting changing leaves the budget alone.
    h.setting = 100;
    h.configListeners[0]!({ affectsConfiguration: () => false });
    expect(hostHeapBudget()).toBe(1800 * MB);
    for (const d of (ctx as { subscriptions: Array<{ dispose(): unknown }> }).subscriptions) d.dispose();
  });

  it("registers the write-snapshot command, which tells the person where the file went", async () => {
    registerHeapDiagnostics(context());
    const path = await h.commands.get(WRITE_HEAP_SNAPSHOT_COMMAND)!();
    expect(path).toBe("/storage/heap/host-1.heapsnapshot");
    expect(h.info).toHaveBeenCalledWith("Heap snapshot written to /storage/heap/host-1.heapsnapshot");
  });

  it("regression: with snapshotOnHeapRefusal on, a refusal writes one auto- snapshot and tells the person", async () => {
    const { writeSnapshot } = await import("./heapSnapshots");
    vi.mocked(writeSnapshot).mockClear();
    h.setting = true;
    const ctx = context();
    registerHeapDiagnostics(ctx);
    // Small numbers so the real free-memory and headroom checks pass on any machine.
    admitHeavy("scan", { readHeap: () => 2 * MB, budgetBytes: 1 * MB });
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    expect(writeSnapshot).toHaveBeenCalledTimes(1);
    expect(vi.mocked(writeSnapshot).mock.calls[0]![4]).toBe("auto-");
    expect(h.info).toHaveBeenCalledWith("The editor was low on memory, so a heap snapshot was saved to /storage/heap/host-1.heapsnapshot for diagnosis.");
    for (const d of (ctx as { subscriptions: Array<{ dispose(): unknown }> }).subscriptions) d.dispose();
  });

  it("regression: a gate refusal appends a `heap: refused` line to the persisted rolling log", () => {
    h.append.mockClear();
    h.setting = false; // snapshotOnHeapRefusal off: only the log line is wanted here
    const ctx = context();
    registerHeapDiagnostics(ctx);
    admitHeavy("review.start", { readHeap: () => 2000 * MB, budgetBytes: 1600 * MB });
    expect(h.append).toHaveBeenCalledWith("heap: refused op=review.start used=2000MB budget=1600MB");
    for (const d of (ctx as { subscriptions: Array<{ dispose(): unknown }> }).subscriptions) d.dispose();
  });
});
