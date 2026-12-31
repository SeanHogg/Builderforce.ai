import { afterEach, describe, expect, it, vi } from "vitest";

const ui = vi.hoisted(() => ({ titles: [] as string[], closed: vi.fn(), info: vi.fn(), warn: vi.fn() }));
vi.mock("vscode", () => ({
  window: {
    showWarningMessage: ui.warn,
    showInformationMessage: ui.info,
    withProgress: (options: { title: string }, work: (p: unknown, token: unknown) => Promise<void>) => {
      ui.titles.push(options.title);
      return work({ report: vi.fn() }, { onCancellationRequested: vi.fn() }).then(ui.closed);
    },
  },
  ProgressLocation: { Notification: 15 },
  commands: { registerCommand: vi.fn(() => ({ dispose() {} })) },
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d)\}/g, (_, i: string) => String(args[Number(i)])) },
}));
vi.mock("../hostBfi/ownModelSpanPoster", () => ({ postOwnModelSpan: vi.fn() }));

import type { LocalCpuSupport, LocalDeviceSupport } from "@seanhogg/builderforce-local-inference";
import { createModelProvisioner, hostModelProvisioner } from "../hostBfi/provision";
import { provisionProgressReporter } from "../hostBfi/provisionProgress";
import { START_READ_BUDGET_MS } from "../shared/degradedRead";
import { downloadNamedModel } from "./downloadModelAction";
import { localRowCopy } from "./localModelLabels";
import { localModelOptions } from "./localModels";
import { tenantModelFit } from "./tenantModelFit";
import { tenantModelRefused } from "./tenantModelRefusal";
import {
  TENANT_ARTIFACTS_PATH,
  TENANT_ROWS_TTL_MS,
  createTenantModelRows,
  downloadableTenantRow,
  installTenantModelRows,
  isUnsupportedTenantModel,
  tenantRowsOf,
  type TenantArtifactView,
  type TenantModelRowsDeps,
} from "./tenantModelRows";
import { routeTenantPick } from "./tenantRoleModels";

/** A tenant's model goes through the one fit: the engine's families, its memory, and whether it runs from disk. */
const GIB = 1024 ** 3;
const FILE = 40 * GIB;
const REF = "local/bfi/tenant-moe";
const FAMILIES = ["qwen3", "qwen3moe"];
const MOE: TenantArtifactView = { id: "moe", format: "gguf", architecture: "qwen3moe", promoted: true, manifest: { id: "moe", files: [{ path: "model.gguf", bytes: FILE }] } };
const sizes = { architecture: "qwen3moe", totalBytes: 36 * GIB, memoryBytes: 36 * GIB, tokenBytes: GIB, minBudgetBytes: 2 * GIB, stepBytes: 0, contextTokens: 8_192 };
const MEMORY = "Needs more memory than this device has to run without a GPU.";

/** The engine of a PC with 32 GiB, which may take 16 of them. */
const engine = (cpu: Partial<LocalCpuSupport> = {}): LocalDeviceSupport => ({
  supported: false,
  f16: false,
  maxBufferBytes: 0,
  backends: {
    cpu: { supported: true, simd: true, threads: 8, kvBudgetBytes: GIB, maxMemoryBytes: 16 * GIB, deviceMemoryBytes: 32 * GIB, architectures: FAMILIES, pagesExperts: true, expertSizes: {}, ...cpu },
  },
});
const TOO_LARGE = engine({ expertSizes: { [REF]: { ...sizes, minBudgetBytes: 20 * GIB } } });

const uninstalls: Array<() => void> = [];
afterEach(() => uninstalls.splice(0).forEach((uninstall) => uninstall()));

/** The editor's rows over that one model, opted into `code`, not read yet. */
function installed(over: Partial<TenantModelRowsDeps>) {
  const deps = {
    fetchJson: async <T,>(path: string) => (path === TENANT_ARTIFACTS_PATH ? { artifacts: [MOE] } : { models: [{ name: "Mixture", artifactId: "moe", roles: ["code"] }] }) as T,
    status: async () => "absent" as const,
    loadable: FAMILIES,
    report: vi.fn(),
    ...over,
  };
  const rows = createTenantModelRows(deps);
  uninstalls.push(installTenantModelRows(rows));
  return { rows, report: deps.report };
}

/** The same, listed because the person asked for the models. */
async function listed(over: Partial<TenantModelRowsDeps>) {
  const editor = installed(over);
  await editor.rows.refresh(true);
  return editor;
}

describe("a tenant's mixture-of-experts model that is larger than the memory", () => {
  it("regression: may not run before its download, and says so in the picker", async () => {
    const { rows } = await listed({ support: async () => engine() });
    expect(rows.localModels()[0]).toMatchObject({ ref: REF, state: "downloadable", readsFromDisk: "unknown" });
    const [option] = localModelOptions(rows.localModels(), localRowCopy);
    expect(option!.runtime).toMatch(/ · Larger than memory, may not run$/);
    expect(option).not.toHaveProperty("unavailable");
    expect(downloadableTenantRow(REF)?.ref).toBe(REF);
  });

  it("regression: runs from disk after it, as the engine read its file", async () => {
    const support = vi.fn(async () => engine({ expertSizes: { [REF]: sizes } }));
    const { rows } = await listed({ status: async () => "ready", support });
    expect(rows.localModels()[0]).toMatchObject({ state: "ready", readsFromDisk: true });
    expect(localModelOptions(rows.localModels(), localRowCopy)[0]!.runtime).toMatch(/ · Runs from disk, slower$/);
    expect(rows.routing().map((entry) => entry.ref)).toEqual([REF]);
    // Asked about the listing being read, which is not published yet.
    expect(support).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ rows: [expect.objectContaining({ ref: REF })] }));
  });

  it("regression: is refused for memory when the least its experts need does not fit, and nothing routes to it or fetches it", async () => {
    const { rows } = await listed({ status: async () => "ready", support: async () => TOO_LARGE });
    expect(rows.localModels()[0]).toMatchObject({ state: "unsupported", reason: "memory_insufficient" });
    expect(localModelOptions(rows.localModels(), localRowCopy)[0]!.unavailable).toBe(MEMORY);
    expect(rows.routing()).toEqual([]);
    expect(downloadableTenantRow(REF)).toBeUndefined();
    const pick = { model: REF, inferenceMode: "specific" as const };
    expect(await routeTenantPick(pick, { turn: true })).toEqual({ ...pick, refused: { model: REF, code: "memory_insufficient", detail: MEMORY } });
    const ports = { isUnsupported: isUnsupportedTenantModel, ensureModel: vi.fn(), warn: vi.fn() };
    expect(await downloadNamedModel(REF, ports)).toBe("no-fit");
    expect(ports.warn).toHaveBeenCalledExactlyOnceWith(MEMORY);
    expect(ports.ensureModel).not.toHaveBeenCalled();
  });

  it("regression: a change of the memory alone is a change of the rows", async () => {
    let support = engine();
    const { rows } = await listed({ support: async () => support });
    expect(await rows.refresh(true)).toBe(false);
    support = engine({ expertMemory: "all" });
    expect(await rows.refresh(true)).toBe(true);
    expect(rows.localModels()[0]).toMatchObject({ state: "unsupported", reason: "memory_insufficient" });
  });

  it("regression: an engine that cannot be asked is reported, and refuses nothing", async () => {
    const { rows, report } = await listed({ support: async () => { throw new Error("no addon"); } });
    expect(rows.localModels()[0]!.state).toBe("downloadable");
    expect(rows.localModels()[0]).not.toHaveProperty("readsFromDisk");
    expect(report).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("no addon"));
    // The same problem again is not told again.
    await rows.refresh(true);
    expect(report).toHaveBeenCalledTimes(1);
  });
});

describe("when the engine is asked, which loads it", () => {
  it("regression: neither the editor's start nor a session change asks while no bfi model is downloaded", async () => {
    const support = vi.fn(async () => engine());
    const { rows } = installed({ support });
    await rows.refresh();
    expect(rows.localModels()[0]).toMatchObject({ ref: REF, state: "downloadable" });
    expect(rows.localModels()[0]).not.toHaveProperty("readsFromDisk");
    rows.reset();
    await rows.refresh();
    expect(rows.localModels()).toHaveLength(1);
    expect(support).not.toHaveBeenCalled();
  });

  it("regression: a downloaded one is asked about at the start", async () => {
    const support = vi.fn(async () => TOO_LARGE);
    const { rows } = installed({ status: async () => "ready", support });
    await rows.refresh();
    expect(support).toHaveBeenCalledTimes(1);
    expect(rows.localModels()[0]!.state).toBe("unsupported");
  });

  it("regression: the person's ask is not settled by a read of the editor's own that is under way", async () => {
    const support = vi.fn(async () => engine());
    const { rows } = installed({ support });
    const own = rows.refresh();
    await Promise.all([own, rows.refresh(true)]);
    expect(support).toHaveBeenCalledTimes(1);
    expect(rows.localModels()[0]!.readsFromDisk).toBe("unknown");
  });

  it("what it said once serves the editor's own reads, without asking again", async () => {
    const support = vi.fn(async () => engine());
    const { rows } = await listed({ support });
    rows.reset();
    await rows.refresh();
    expect(rows.localModels()[0]!.readsFromDisk).toBe("unknown");
    expect(support).toHaveBeenCalledTimes(1);
  });

  it("regression: an engine that does not answer holds no listing, is told once and asked once, and its late answer is used by the next", async () => {
    vi.useFakeTimers();
    try {
      let answer!: (record: LocalDeviceSupport) => void;
      const support = vi.fn(() => new Promise<LocalDeviceSupport>((resolve) => { answer = resolve; }));
      const { rows, report } = installed({ support });
      for (let i = 0; i < 2; i++) {
        const listing = rows.refresh(true);
        await vi.advanceTimersByTimeAsync(START_READ_BUDGET_MS + 1);
        await listing;
        expect(rows.localModels()[0]).toMatchObject({ ref: REF, state: "downloadable" });
      }
      expect(support).toHaveBeenCalledTimes(1);
      expect(report).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("did not answer"));

      answer(engine({ expertMemory: "all" }));
      await vi.advanceTimersByTimeAsync(0);
      await rows.refresh();
      rows.reset();
      await rows.refresh();
      expect(rows.localModels()[0]).toMatchObject({ state: "unsupported", reason: "memory_insufficient" });
      expect(support).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a refusal while the platform cannot list the models", () => {
  /** Listed as refused for memory, promoted and opted into `code`; then offline, on a machine where it may run. */
  async function refusedThenOffline(failure: () => Promise<undefined>) {
    let offline = false;
    let record = engine({ expertMemory: "all" });
    const fetchJson = vi.fn(async (path: string) =>
      offline ? failure() : path === TENANT_ARTIFACTS_PATH ? { artifacts: [MOE] } : { models: [{ name: "Mixture", artifactId: "moe", roles: ["code"] }] });
    const support = vi.fn(async () => record);
    const { rows, report } = await listed({ fetchJson: fetchJson as TenantModelRowsDeps["fetchJson"], support });
    expect(rows.localModels()[0]).toMatchObject({ state: "unsupported", reason: "memory_insufficient" });
    expect(rows.routing()).toEqual([]);
    offline = true;
    record = engine();
    for (const heard of [fetchJson, support]) heard.mockClear();
    return { rows, report, support, fetchJson, online: () => { offline = false; } };
  }
  const noAnswer = async () => undefined;
  const throws = async () => { throw new Error("fetch failed"); };

  it.each([["gives no answer", noAnswer, 0], ["fails", throws, 1]] as const)("regression: a read that %s clears it when the person asked, and is not cached", async (_, failure, reports) => {
    const { rows, report, fetchJson, online } = await refusedThenOffline(failure);
    const listing = rows.rows();
    expect(await rows.refresh(true)).toBe(true);
    expect(rows.localModels()[0]).toMatchObject({ ref: REF, state: "downloadable", readsFromDisk: "unknown" });
    expect(rows.routing()).toEqual([expect.objectContaining({ ref: REF, roles: ["code"], promoted: true })]);
    expect(rows.rows()).toBe(listing);
    expect(report).toHaveBeenCalledTimes(reports);
    if (reports) expect(report).toHaveBeenCalledWith("[models] tenant models unreadable; keeping the last list: fetch failed");
    online();
    fetchJson.mockClear();
    await rows.refresh();
    expect(fetchJson).toHaveBeenCalledWith(TENANT_ARTIFACTS_PATH);
  });

  it.each([["gives no answer", noAnswer], ["fails", throws]] as const)("regression: the editor's own read that %s changes nothing and asks nothing", async (_, failure) => {
    const { rows, support, fetchJson } = await refusedThenOffline(failure);
    const models = rows.localModels();
    const later = Date.now() + TENANT_ROWS_TTL_MS + 1;
    const clock = vi.spyOn(Date, "now").mockReturnValue(later);
    uninstalls.push(() => clock.mockRestore());
    expect(await rows.refresh()).toBe(false);
    expect(fetchJson).toHaveBeenCalled();
    expect(rows.localModels()).toBe(models);
    expect(support).not.toHaveBeenCalled();
  });

  it("regression: a reset while the engine is asked drops the answer", async () => {
    const { rows, support } = await refusedThenOffline(noAnswer);
    let answer!: (record: LocalDeviceSupport) => void;
    support.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    const asked = rows.refresh(true);
    await vi.waitFor(() => expect(support).toHaveBeenCalledTimes(1));
    rows.reset();
    answer(engine());
    expect(await asked).toBe(false);
    expect(rows.localModels()).toEqual([]);
    // Signed out: there is nothing left to judge.
    await rows.refresh(true);
    expect(support).toHaveBeenCalledTimes(1);
  });
});

it("regression: a pick and a download the engine refuses only now say why", async () => {
  const { rows } = installed({ support: async () => TOO_LARGE });
  await rows.refresh();
  // As the provisioner does (`onRefused`): the refusal lists the models again.
  const ensureModel = vi.fn(async () => {
    await rows.refresh(true);
    return "no-fit" as const;
  });
  uninstalls.push(hostModelProvisioner.install({ ensure: vi.fn(), ensureModel }));
  const pick = { model: REF, inferenceMode: "hybrid" as const };
  expect(await routeTenantPick(pick, { turn: true })).toEqual({ ...pick, pickUnavailable: { model: REF, detail: MEMORY } });

  rows.reset();
  const warn = vi.fn();
  expect(await downloadNamedModel(REF, { isUnsupported: isUnsupportedTenantModel, ensureModel, warn })).toBe("no-fit");
  expect(warn).toHaveBeenCalledExactlyOnceWith(MEMORY);
});

describe("what the person is told of a pick and a download", () => {
  const ports = (warn = vi.fn()) => ({ isUnsupported: isUnsupportedTenantModel, ensureModel: (ref: string) => hostModelProvisioner.ensureModel(ref), warn });
  const pick = { model: REF, inferenceMode: "hybrid" as const };

  /** The provisioner as the editor wires it, over an engine and a store. */
  function provisioning(support: () => Promise<LocalDeviceSupport>, download = vi.fn(async (): Promise<void> => undefined)) {
    const provisioner = createModelProvisioner({
      available: () => true, store: { status: async () => "absent" as const, download }, support, onReady: vi.fn(),
      onRefused: tenantModelRefused, rowOf: downloadableTenantRow, report: provisionProgressReporter(),
    });
    uninstalls.push(hostModelProvisioner.install(provisioner));
    ui.titles.length = 0;
    for (const heard of [ui.closed, ui.info, ui.warn]) heard.mockClear();
    return download;
  }

  it.each(["pick", "download"])("regression: a refusal for memory ends with its cause: the next %s is tried", async (action) => {
    let support = engine({ expertMemory: "all" });
    await listed({ support: async () => support });
    expect(isUnsupportedTenantModel(REF)).toBe(true);
    const download = provisioning(async () => support);
    support = engine({ expertMemory: "auto" });
    if (action === "pick") expect(await routeTenantPick(pick, { turn: true })).toBeUndefined();
    else expect(await downloadNamedModel(REF, ports())).toBe("downloaded");
    expect(download).toHaveBeenCalledTimes(1);
  });

  it("regression: the download's title says that the model may not run", async () => {
    await listed({ support: async () => engine() });
    provisioning(async () => engine());
    expect(await downloadNamedModel(REF, ports())).toBe("downloaded");
    expect(ui.titles).toEqual([expect.stringContaining("Mixture (Larger than memory, may not run)")]);
    expect(ui.info).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("runs on this machine"));
  });

  it("regression: a model that its file shows does not fit is never said to run, and the reason is told", async () => {
    let support = engine();
    await listed({ support: async () => support });
    provisioning(async () => support, vi.fn(async () => void (support = TOO_LARGE)));
    const warn = vi.fn();
    expect(await downloadNamedModel(REF, ports(warn))).toBe("no-fit");
    expect(ui.closed).toHaveBeenCalledTimes(1);
    expect(ui.info).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledExactlyOnceWith(MEMORY);
  });

  it("an engine that cannot be asked about the downloaded file refuses nothing", async () => {
    await listed({ support: async () => engine() });
    const support = vi.fn(async () => engine()).mockResolvedValueOnce(engine()).mockRejectedValueOnce(new Error("no addon"));
    provisioning(support);
    expect(await downloadNamedModel(REF, ports())).toBe("downloaded");
    expect(support).toHaveBeenCalledTimes(2);
    expect(ui.info).toHaveBeenCalledTimes(1);
  });

  it("regression: the reason is told where the models cannot be listed again, and ends with the next answer", async () => {
    let offline = false;
    const fetchJson = async <T,>(path: string): Promise<T> => {
      if (offline) throw new Error("fetch failed");
      return (path === TENANT_ARTIFACTS_PATH ? { artifacts: [MOE] } : { models: [{ name: "Mixture", artifactId: "moe" }] }) as T;
    };
    let support = TOO_LARGE;
    const { rows } = installed({ fetchJson, support: async () => support });
    await rows.refresh();
    const download = provisioning(async () => support);
    offline = true;
    const warn = vi.fn();
    expect(await downloadNamedModel(REF, ports(warn))).toBe("no-fit");
    expect(warn).toHaveBeenCalledExactlyOnceWith(MEMORY);
    expect(await routeTenantPick(pick, { turn: true })).toEqual({ ...pick, pickUnavailable: { model: REF, detail: MEMORY } });
    expect(download).not.toHaveBeenCalled();
    offline = false;
    support = engine();
    await rows.refresh(true);
    expect(await routeTenantPick(pick, {})).toBeUndefined();
  });

  it("regression: the reason is told where the listing got no answer from the engine", async () => {
    await listed({ support: async () => { throw new Error("no addon"); } });
    provisioning(async () => TOO_LARGE);
    const warn = vi.fn();
    expect(await downloadNamedModel(REF, ports(warn))).toBe("no-fit");
    expect(isUnsupportedTenantModel(REF)).toBe(false);
    expect(warn).toHaveBeenCalledExactlyOnceWith(MEMORY);
  });
});

describe("tenantModelFit", () => {
  const [row] = tenantRowsOf([MOE], []);

  it("asks the platform's list of families first, and then the engine's", () => {
    const unsupported = { fits: false, reason: "architecture_unsupported" };
    expect(tenantModelFit(row!, engine(), ["qwen3"])).toEqual(unsupported);
    expect(tenantModelFit(row!, engine({ architectures: ["qwen3"] }), FAMILIES)).toMatchObject(unsupported);
    expect(tenantModelFit(row!, undefined, FAMILIES)).toBeUndefined();
  });

  it("does not judge a model another engine runs by the bfi engine", () => {
    expect(tenantModelFit({ ...row!, runtime: "webllm" }, TOO_LARGE, FAMILIES)).toBeUndefined();
  });
});

it("regression: the provisioner asks the engine as it is now, and fetches nothing that does not fit", async () => {
  const [row] = tenantRowsOf([MOE], []);
  const store = { status: vi.fn(async () => "absent" as const), download: vi.fn(async () => undefined) };
  const onRefused = vi.fn(async (_ref: string, _reason: string) => undefined);
  const ensure = (support: LocalDeviceSupport) =>
    createModelProvisioner({ available: () => true, store, onReady: vi.fn(), onRefused, report: vi.fn(), rowOf: () => row, support: async () => support }).ensureModel(REF);
  expect(await ensure(TOO_LARGE)).toBe("no-fit");
  expect(onRefused).toHaveBeenCalledExactlyOnceWith(REF, "memory_insufficient");
  expect(store.status).not.toHaveBeenCalled();
  expect(store.download).not.toHaveBeenCalled();
  expect(await ensure(engine())).toBe("downloaded");
});
