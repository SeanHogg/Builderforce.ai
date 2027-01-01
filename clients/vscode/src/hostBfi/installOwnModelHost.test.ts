import { readFileSync } from "node:fs";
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
  warn: vi.fn(),
  status: vi.fn(() => ({ dispose: vi.fn() })),
  settings: {} as Record<string, string>,
}));

vi.mock("vscode", () => ({ env: { appRoot: "/app" }, workspace: { getConfiguration: (section: string) => ({ get: (key: string, unset: string) => h.settings[`${section}.${key}`] ?? unset }) }, l10n: { t: (text: string) => text }, window: { showWarningMessage: h.warn, setStatusBarMessage: h.status } }));

vi.mock("./runtime", () => ({
  installHostBfiRuntime: (options: Record<string, unknown>) => {
    h.runtimeOptions = options;
    return h.hostBfi;
  },
}));
vi.mock("./ownModelSpanPoster", () => ({
  createOwnModelSpanPoster: () => h.poster,
  currentSpanWorkspace: () => ({ tenantId: 1 }),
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

/** The machine-wide state every window of the editor shares. */
function memento() {
  const values = new Map<string, unknown>();
  return { get: (key: string) => values.get(key), update: async (key: string, value: unknown) => void values.set(key, value) };
}

function context() {
  return {
    extensionPath: "/ext",
    globalStorageUri: { fsPath: "/storage" },
    secrets: { get: vi.fn() },
    extension: { packageJSON: { version: "1.0.0" } },
    globalState: memento(),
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

  it("regression: the experts' memory is the setting as it is now, unchecked, and the manifest declares it with the same default", () => {
    installOwnModelHost(context() as never, {} as never, vi.fn());
    const expertMemory = h.runtimeOptions!.expertMemory as () => string;
    expect(expertMemory()).toBe("auto");
    h.settings["builderforce.localModels.expertMemory"] = "plenty";
    expect(expertMemory()).toBe("plenty");
    delete h.settings["builderforce.localModels.expertMemory"];
    const manifest = readFileSync(new URL("../../package.json", import.meta.url), "utf8");
    const declared = JSON.parse(manifest).contributes.configuration;
    const properties = Object.assign({}, ...[declared].flat().map((group: { properties: object }) => group.properties));
    expect(properties["builderforce.localModels.expertMemory"]).toMatchObject({ type: "string", default: "auto" });
  });

  it("shows the serving build and backend and clears the status on release and disposal", () => {
    const ctx = context();
    installOwnModelHost(ctx as never, {} as never, vi.fn());
    const activity = h.runtimeOptions!.onActivity as (frame: unknown) => void;
    activity({ native: true, backend: "webgpu" });
    expect(h.status).toHaveBeenLastCalledWith(expect.stringMatching(/BFI [0-9.]+ · [a-f0-9]{8} · N-API · GPU/));
    const gpu = h.status.mock.results.at(-1)!.value;
    activity(undefined);
    expect(gpu.dispose).toHaveBeenCalledOnce();
    activity({ native: false, backend: "cpu" });
    expect(h.status).toHaveBeenLastCalledWith(expect.stringContaining("WASM · CPU"));
    for (const item of ctx.subscriptions) item.dispose();
    expect(h.status.mock.results.at(-1)!.value.dispose).toHaveBeenCalledOnce();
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

  describe("the native engine did not load (OWN-G041)", () => {
    const SLOWER = "Local models run slower in this window because the built-in engine did not load.";
    const REINSTALL = `${SLOWER} Reinstall the extension to fix it.`;
    const fail = (error: unknown) => {
      h.warn.mockClear();
      const report = vi.fn();
      installOwnModelHost(context() as never, {} as never, report);
      expect(h.warn).not.toHaveBeenCalled();
      (h.runtimeOptions!.onNativeFailure as (error: unknown) => void)(error);
      return report;
    };

    it("regression: the error is reported and the window warned, with no reinstall advice", () => {
      const report = fail(new Error("vulkan-1.dll not found"));
      expect(report).toHaveBeenCalledWith(expect.stringContaining("vulkan-1.dll not found"));
      expect(h.warn.mock.calls).toEqual([[SLOWER]]);
    });

    it("regression: a build mismatch, known by its code, adds the reinstall advice", () => {
      const report = fail(Object.assign(new Error("other build"), { code: "addon_mismatch" }));
      expect(report).toHaveBeenCalledWith(expect.stringContaining("other build"));
      expect(h.warn.mock.calls).toEqual([[REINSTALL]]);
    });

    it("regression: warns once per extension version on a machine; every window still reports it", () => {
      h.warn.mockClear();
      const globalState = memento();
      const openWindow = (version: string) => {
        const report = vi.fn();
        installOwnModelHost({ ...context(), globalState, extension: { packageJSON: { version } } } as never, {} as never, report);
        (h.runtimeOptions!.onNativeFailure as (error: unknown) => void)(new Error("no driver"));
        expect(report).toHaveBeenCalledWith(expect.stringContaining("no driver"));
        return h.warn.mock.calls.length;
      };
      expect([openWindow("1.0.0"), openWindow("1.0.0"), openWindow("1.0.1"), openWindow("1.0.1")]).toEqual([1, 1, 2, 2]);
    });

    it("a warning that could not be recorded is still shown, and the failure reported", async () => {
      h.warn.mockClear();
      const report = vi.fn();
      const globalState = { get: () => undefined, update: async () => Promise.reject(new Error("storage is read-only")) };
      installOwnModelHost({ ...context(), globalState } as never, {} as never, report);
      (h.runtimeOptions!.onNativeFailure as (error: unknown) => void)(new Error("no driver"));
      expect(h.warn).toHaveBeenCalledTimes(1);
      await vi.waitFor(() => expect(report).toHaveBeenCalledWith(expect.stringContaining("storage is read-only")));
    });

    it("the message text never decides the advice", () => {
      fail(new Error("addon_mismatch"));
      expect(h.warn.mock.calls).toEqual([[SLOWER]]);
    });

    it.each(["", ".de", ".es", ".fr", ".zh-cn"])("both warnings are in bundle.l10n%s.json", (locale) => {
      const bundle = JSON.parse(readFileSync(new URL(`../../l10n/bundle.l10n${locale}.json`, import.meta.url), "utf8"));
      for (const key of [SLOWER, REINSTALL]) expect(bundle[key], key).toBeTruthy();
    });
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
