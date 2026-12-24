import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  runtimeOptions: undefined as undefined | Record<string, unknown>,
  hostBfi: { dispose: vi.fn() },
  tenantHost: {
    rows: { rows: vi.fn(() => [{ ref: "local/bfi/tenant-a1" }]), manifestOf: vi.fn((id: string) => ({ id })) },
    refresh: vi.fn(async () => undefined),
    dispose: vi.fn(),
  },
  poster: vi.fn(),
  uninstallPoster: vi.fn(),
  fetchAuthed: vi.fn(),
  rowsArgs: [] as unknown[],
}));

vi.mock("./runtime", () => ({
  installHostBfiRuntime: (options: Record<string, unknown>) => {
    h.runtimeOptions = options;
    return h.hostBfi;
  },
}));
vi.mock("./ownModelSpanPoster", () => ({
  createOwnModelSpanPoster: () => h.poster,
  installOwnModelSpanPoster: () => h.uninstallPoster,
}));
vi.mock("../models/tenantModelRowsHost", () => ({
  installEditorTenantModelRows: (...args: unknown[]) => {
    h.rowsArgs = args;
    return h.tenantHost;
  },
}));
vi.mock("../bfApi/transport", () => ({ fetchAuthed: h.fetchAuthed }));

import { installTenantModelRows } from "../models/tenantModelRows";
import { installOwnModelHost, refreshTenantModelsForPicker } from "./installOwnModelHost";

function context() {
  return {
    extensionPath: "/ext",
    globalStorageUri: { fsPath: "/storage" },
    secrets: { get: vi.fn() },
    subscriptions: [] as Array<{ dispose(): void }>,
  };
}

describe("installOwnModelHost", () => {
  it("regression: installs the span poster, the host runtime over the tenant rows, and the rows — all disposed with the extension", () => {
    const ctx = context();
    const bridge = { receive: vi.fn() };
    const report = vi.fn();
    const own = installOwnModelHost(ctx as never, bridge as never, report);

    expect(own.hostBfi).toBe(h.hostBfi);
    expect(own.tenantModels).toBe(h.tenantHost);
    expect(h.runtimeOptions).toMatchObject({ extensionPath: "/ext", storagePath: "/storage", bridge, postSpan: h.poster, report });
    expect(h.rowsArgs).toEqual([ctx.secrets, h.hostBfi, report]);

    // The runtime reads the installed rows per call.
    expect((h.runtimeOptions!.tenantRows as () => unknown[])()).toEqual([{ ref: "local/bfi/tenant-a1" }]);
    expect((h.runtimeOptions!.tenantManifest as (id: string) => unknown)("art1")).toEqual({ id: "art1" });

    for (const d of ctx.subscriptions) d.dispose();
    expect(h.uninstallPoster).toHaveBeenCalled();
    expect(h.hostBfi.dispose).toHaveBeenCalled();
    expect(h.tenantHost.dispose).toHaveBeenCalled();
  });

  it("a tenant file fetch goes through the signed-in client, and signed out it fails as not_signed_in", async () => {
    installOwnModelHost(context() as never, {} as never, vi.fn());
    const tenantFetch = h.runtimeOptions!.tenantFetch as (path: string, init?: RequestInit) => Promise<Response>;
    const res = new Response("ok");
    h.fetchAuthed.mockResolvedValueOnce(res);
    await expect(tenantFetch("/api/models/artifacts/a1/files/model.gguf")).resolves.toBe(res);
    h.fetchAuthed.mockResolvedValueOnce(undefined);
    await expect(tenantFetch("/api/x")).rejects.toThrow("not_signed_in");
  });
});

describe("refreshTenantModelsForPicker", () => {
  it("regression: a listing slower than the budget never holds the picker; the delay is reported", async () => {
    const log = vi.fn();
    const slow = { refresh: () => new Promise<void>(() => undefined) };
    vi.useFakeTimers();
    try {
      const done = refreshTenantModelsForPicker(50, log, slow as never);
      await vi.advanceTimersByTimeAsync(60);
      await expect(done).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
    expect(log).toHaveBeenCalledWith(expect.stringContaining("tenant models did not answer within 50 ms"));
  });

  it("waits for a listing that answers within the budget", async () => {
    const refresh = vi.fn(async () => undefined);
    await refreshTenantModelsForPicker(1_000, vi.fn(), { refresh } as never);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("no rows installed: nothing to wait for", async () => {
    await expect(refreshTenantModelsForPicker(undefined)).resolves.toBeUndefined();
  });

  it("regression: with no argument it force-refreshes THE installed tenant rows, and nothing once uninstalled", async () => {
    const refresh = vi.fn(async () => true);
    const uninstall = installTenantModelRows({ refresh } as never);
    await refreshTenantModelsForPicker();
    expect(refresh).toHaveBeenCalledWith(true);

    uninstall();
    refresh.mockClear();
    await refreshTenantModelsForPicker();
    expect(refresh).not.toHaveBeenCalled();
  });
});
