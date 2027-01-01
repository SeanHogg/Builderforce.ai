/**
 * A tenant model of a family the local engine cannot load (own-model spec section 4, "Serve"): it is
 * listed with the reason, takes no stage, and nothing on any path downloads it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  window: { showWarningMessage: vi.fn() },
  commands: { registerCommand: vi.fn(() => ({ dispose() {} })) },
  l10n: { t: (message: string) => message },
}));
vi.mock("../hostBfi/ownModelSpanPoster", () => ({ postOwnModelSpan: vi.fn() }));

import { createModelProvisioner, hostModelProvisioner } from "../hostBfi/provision";
import { downloadNamedModel } from "./downloadModelAction";
import { localRowCopy } from "./localModelLabels";
import { localModelOptions } from "./localModels";
import {
  TENANT_ARTIFACTS_PATH,
  createTenantModelRows,
  downloadableTenantRow,
  installTenantModelRows,
  isUnsupportedTenantModel,
  type TenantArtifactView,
} from "./tenantModelRows";
import { decideTenantStageModel, routeTenantPick } from "./tenantRoleModels";

const REASON = "This model's type isn't supported by the local engine yet.";

const gguf = (id: string, architecture?: string): TenantArtifactView => ({
  id, format: "gguf", promoted: true, ...(architecture ? { architecture } : {}), manifest: { files: [{ path: "model.gguf", bytes: 2_048 }] },
});
const adapter = (id: string, base: string): TenantArtifactView => ({
  id, format: "lora-adapter", promoted: true, baseArtifactId: base, manifest: { files: [{ path: "adapter_model.safetensors", bytes: 64 }] },
});
const ref = (id: string) => `local/bfi/tenant-${id}`;

const uninstalls: Array<() => void> = [];
afterEach(() => uninstalls.splice(0).forEach((uninstall) => uninstall()));

/** The editor's rows over a listing in which every model opted into `code`, and every file is on disk when `ready`. */
async function install(artifacts: TenantArtifactView[], ready = false) {
  const rows = createTenantModelRows({
    fetchJson: async <T,>(path: string) =>
      (path === TENANT_ARTIFACTS_PATH ? { artifacts } : { models: artifacts.map((a) => ({ name: `Bot ${String(a.id)}`, artifactId: a.id, roles: ["code"] })) }) as T,
    status: async () => (ready ? "ready" : "absent"),
    report: vi.fn(),
  });
  uninstalls.push(installTenantModelRows(rows));
  await rows.refresh();
  return rows;
}

/** The real provisioner over a store that records what it is asked. */
function provisioner(architectures: string[] = ["qwen3"], error?: Error) {
  const store = { status: vi.fn(async () => "absent" as const), download: vi.fn(async () => undefined) };
  uninstalls.push(hostModelProvisioner.install(createModelProvisioner({
    available: () => true, store, onReady: vi.fn(), rowOf: downloadableTenantRow, report: vi.fn(),
    support: async () => {
      if (error) throw error;
      return {
        supported: false, f16: false, maxBufferBytes: 0,
        backends: { cpu: { supported: true, simd: true, threads: 4, architectures } },
      };
    },
  } as unknown as Parameters<typeof createModelProvisioner>[0])));
  return store;
}

describe("a tenant model the local engine cannot load", () => {
  it("regression: unlisted families and a case mismatch, and an adapter over one, are listed with the reason even when downloaded", async () => {
    const rows = await install([gguf("bad", "mamba2"), gguf("oldq", "qwen2"), gguf("cap", "Qwen3"), adapter("lora", "bad")], true);
    expect(rows.localModels().map((m) => [m.ref, m.state, m.reason])).toEqual(
      ["bad", "oldq", "cap", "lora"].map((id) => [ref(id), "unsupported", "architecture_unsupported"]),
    );
    for (const option of localModelOptions(rows.localModels(), localRowCopy)) expect(option.unavailable).toBe(REASON);
  });

  it("regression: a qwen3 row, one with no recorded family, and an adapter over qwen3 still run", async () => {
    const rows = await install([gguf("q3", "qwen3"), gguf("old"), adapter("lora", "q3")], true);
    expect(rows.localModels().map((m) => m.state)).toEqual(["ready", "ready", "ready"]);
    expect(rows.routing().map((entry) => entry.ref)).toEqual([ref("q3"), ref("old"), ref("lora")]);
    for (const option of localModelOptions(rows.localModels(), localRowCopy)) expect(option).not.toHaveProperty("unavailable");
    expect(downloadableTenantRow(ref("q3"))?.ref).toBe(ref("q3"));
    expect(isUnsupportedTenantModel("local/bfi/tenant-unknown")).toBe(false);
  });

  it.each(["qwen35", "llama", "gemma3", "phi3"])("regression: %s and its adapter can be picked and routed on CPU", async (family) => {
    const rows = await install([gguf("base", family), adapter("lora", "base")], true);
    expect(rows.localModels().map((m) => m.state)).toEqual(["ready", "ready"]);
    expect(rows.routing().map((entry) => entry.ref)).toEqual([ref("base"), ref("lora")]);
    for (const id of ["base", "lora"]) {
      expect(isUnsupportedTenantModel(ref(id))).toBe(false);
      expect(downloadableTenantRow(ref(id))?.requires.architecture).toBe(family);
    }
  });

  it("regression: Mamba-1 can route on CPU but its adapter cannot", async () => {
    const rows = await install([gguf("base", "mamba"), adapter("lora", "base")], true);
    expect(rows.localModels().map((m) => m.state)).toEqual(["ready", "unsupported"]);
    expect(rows.routing().map((entry) => entry.ref)).toEqual([ref("base")]);
    expect(isUnsupportedTenantModel(ref("lora"))).toBe(true);
  });

  it.each(["llama", "mamba"])("regression: the installed list can refuse %s and its adapter before any download", async (family) => {
    await install([gguf("base", family), adapter("lora", "base")]);
    const supported = ["qwen3"];
    const store = provisioner(supported);
    for (const id of ["base", "lora"]) expect(await hostModelProvisioner.ensureModel(ref(id))).toBe("no-fit");
    expect(store.status).not.toHaveBeenCalled();
    expect(store.download).not.toHaveBeenCalled();
    supported.push(family);
    expect(await hostModelProvisioner.ensureModel(ref("base"))).toBe("downloaded");
    expect(store.download).toHaveBeenCalledTimes(1);
  });

  it("regression: a failed family probe cannot start a tenant download", async () => {
    await install([gguf("base", "llama")]);
    const store = provisioner([], new Error("support unavailable"));
    expect(await hostModelProvisioner.ensureModel(ref("base"))).toBe("failed");
    expect(store.download).not.toHaveBeenCalled();
  });

  it("regression: a stage neither routes to it nor offers its download, even when its files are here", async () => {
    const rows = await install([gguf("bad", "mamba2"), adapter("lora", "bad")], true);
    expect(rows.routing()).toEqual([]);
    const offer = vi.fn();
    expect(decideTenantStageModel("code", undefined, { entries: rows.routing, isReady: () => true, offer, postSpan: vi.fn() })).toBeUndefined();
    expect(offer).not.toHaveBeenCalled();
  });

  it("regression: a picked one downloads nothing: Hybrid answers with Auto and says why", async () => {
    await install([gguf("bad", "mamba2")]);
    const store = provisioner();
    const pick = { model: ref("bad"), inferenceMode: "hybrid" as const };
    expect(await routeTenantPick(pick, { turn: true })).toEqual({ ...pick, pickUnavailable: { model: ref("bad"), detail: REASON } });
    expect(store.status).not.toHaveBeenCalled();
    expect(store.download).not.toHaveBeenCalled();
  });

  it("regression: the Download action refuses it with the reason, and the provisioner knows no such row", async () => {
    await install([gguf("bad", "mamba2"), gguf("q3", "qwen3")]);
    const store = provisioner();
    const warn = vi.fn();
    const ports = { isUnsupported: isUnsupportedTenantModel, ensureModel: (r: string) => hostModelProvisioner.ensureModel(r), warn };
    expect(await downloadNamedModel(ref("bad"), ports)).toBe("no-fit");
    expect(warn).toHaveBeenCalledExactlyOnceWith(REASON);
    expect(await hostModelProvisioner.ensureModel(ref("bad"))).toBe("no-fit");
    expect(store.download).not.toHaveBeenCalled();
    expect(await downloadNamedModel(ref("q3"), ports)).toBe("downloaded");
    expect(store.download).toHaveBeenCalledTimes(1);
  });
});
