import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<unknown>>(),
  configListeners: [] as Array<(e: { affectsConfiguration: (k: string) => boolean }) => void>,
  setting: undefined as unknown,
  info: vi.fn(),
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
vi.mock("../knowledge/knowledgeRollingLog", () => ({ knowledgeLogFile: () => "f", sharedRollingLog: () => ({ append: vi.fn(), tail: async () => [] }) }));
vi.mock("./heapSnapshots", async (orig) => ({
  ...(await orig<typeof import("./heapSnapshots")>()),
  installNearLimitSnapshot: () => true,
  writeSnapshot: vi.fn(async () => "/storage/heap/host-1.heapsnapshot"),
}));

const { budgetBytesOfSetting, registerHeapDiagnostics, WRITE_HEAP_SNAPSHOT_COMMAND, HOST_HEAP_BUDGET_SETTING } = await import("./heapDiagnosticsHost");
const { hostHeapBudget, resetHostHeapBudget } = await import("../knowledge/hostHeapBudget");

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
});
