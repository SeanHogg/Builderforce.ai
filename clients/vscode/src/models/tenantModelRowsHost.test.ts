import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  create: vi.fn((_deps: unknown) => undefined),
  rows: {
    rows: () => [],
    localModels: () => [],
    routing: () => [],
    manifestOf: () => undefined,
    refresh: vi.fn(async (_force?: boolean) => true),
    refreshAfterChange: async () => false,
    reset: () => undefined,
  },
}));

vi.mock("../bfApi/transport", () => ({ authed: vi.fn() }));
vi.mock("../bfApi/session", () => ({ onSessionChange: vi.fn() }));
vi.mock("./tenantModelRows", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./tenantModelRows")>()),
  createTenantModelRows: (deps: unknown) => {
    h.create(deps);
    return h.rows;
  },
}));

import { onSessionChange } from "../bfApi/session";
import { installedTenantModelRows, type TenantModelRowsDeps } from "./tenantModelRows";
import { installEditorTenantModelRows } from "./tenantModelRowsHost";

describe("installEditorTenantModelRows", () => {
  it("regression: the rows are judged by the host engine's record, for the listing being read", async () => {
    const record = { supported: false, f16: false, maxBufferBytes: 0 };
    const host = { store: { status: async () => "absent" as const }, support: vi.fn(async () => record), refresh: vi.fn(async () => undefined), pushTenantTraces: vi.fn() };
    const installed = installEditorTenantModelRows({} as never, host, vi.fn());
    const deps = h.create.mock.calls.at(-1)![0] as TenantModelRowsDeps;
    const snapshot = { rows: [], manifestOf: () => undefined };
    expect(await deps.support!(snapshot)).toBe(record);
    expect(host.support).toHaveBeenCalledExactlyOnceWith(snapshot);
    installed.dispose();
  });

  it("regression: the editor's start and a session change read the models without asking for them; the picker asks", async () => {
    const host = { store: { status: async () => "absent" as const }, support: vi.fn(), refresh: vi.fn(async () => undefined), pushTenantTraces: vi.fn() };
    vi.mocked(onSessionChange).mockClear();
    h.rows.refresh.mockClear();
    const installed = installEditorTenantModelRows({} as never, host, vi.fn());
    (vi.mocked(onSessionChange).mock.calls[0]![0] as () => void)();
    expect(h.rows.refresh.mock.calls.map(([asked]) => asked ?? false)).toEqual([false, false]);
    await installed.refresh();
    expect(h.rows.refresh).toHaveBeenLastCalledWith(true);
    installed.dispose();
  });

  it("regression: THE installed rows' refresh also re-reads the host when the rows changed, and the slot empties on dispose", async () => {
    const host = { store: { status: async () => "absent" as const }, support: vi.fn(), refresh: vi.fn(async () => undefined), pushTenantTraces: vi.fn() };
    const installed = installEditorTenantModelRows({} as never, host, vi.fn());
    await vi.waitFor(() => expect(host.refresh).toHaveBeenCalledTimes(1));
    host.refresh.mockClear();
    h.rows.refresh.mockClear();

    expect(await installedTenantModelRows()!.refresh(true)).toBe(true);
    expect(h.rows.refresh).toHaveBeenCalledWith(true);
    expect(host.refresh).toHaveBeenCalledTimes(1);

    h.rows.refresh.mockResolvedValueOnce(false);
    await installedTenantModelRows()!.refresh(true);
    expect(host.refresh).toHaveBeenCalledTimes(1);

    installed.dispose();
    expect(installedTenantModelRows()).toBeUndefined();
  });

  it("regression: a workspace switch drops the worker's traces right after the reset, before the new listing is read, with no full host refresh", async () => {
    const order: string[] = [];
    const host = {
      store: { status: async () => "absent" as const },
      support: vi.fn(),
      refresh: vi.fn(async () => void order.push("host.refresh")),
      pushTenantTraces: vi.fn(() => void order.push("pushTenantTraces")),
    };
    const reset = vi.spyOn(h.rows, "reset").mockImplementation(() => void order.push("reset"));
    vi.mocked(onSessionChange).mockClear();
    const installed = installEditorTenantModelRows({} as never, host, vi.fn());
    await vi.waitFor(() => expect(order).toEqual(["host.refresh"]));
    order.length = 0;

    let answer!: (changed: boolean) => void;
    h.rows.refresh.mockImplementationOnce(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    (vi.mocked(onSessionChange).mock.calls[0]![0] as () => void)();
    expect(order).toEqual(["reset", "pushTenantTraces"]);

    answer(true);
    await vi.waitFor(() => expect(order).toEqual(["reset", "pushTenantTraces", "host.refresh"]));
    reset.mockRestore();
    installed.dispose();
  });
});
