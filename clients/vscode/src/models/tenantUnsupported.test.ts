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
function provisioner() {
  const store = { status: vi.fn(async () => "absent" as const), download: vi.fn(async () => undefined) };
  uninstalls.push(hostModelProvisioner.install(createModelProvisioner({
    available: () => true, store, support: vi.fn(), onReady: vi.fn(), rowOf: downloadableTenantRow, report: vi.fn(),
  } as unknown as Parameters<typeof createModelProvisioner>[0])));
  return store;
}

describe("a tenant model the local engine cannot load", () => {
  it("regression: llama, qwen35 and Qwen3 rows, and an adapter over one, are listed with the reason even when downloaded", async () => {
    const rows = await install([gguf("ll", "llama"), gguf("q35", "qwen35"), gguf("cap", "Qwen3"), adapter("lora", "ll")], true);
    expect(rows.localModels().map((m) => [m.ref, m.state, m.reason])).toEqual(
      ["ll", "q35", "cap", "lora"].map((id) => [ref(id), "unsupported", "architecture_unsupported"]),
    );
    for (const option of localModelOptions(rows.localModels(), REASON)) expect(option.unavailable).toBe(REASON);
  });

  it("regression: a qwen3 row, one with no recorded family, and an adapter over qwen3 still run", async () => {
    const rows = await install([gguf("q3", "qwen3"), gguf("old"), adapter("lora", "q3")], true);
    expect(rows.localModels().map((m) => m.state)).toEqual(["ready", "ready", "ready"]);
    expect(rows.routing().map((entry) => entry.ref)).toEqual([ref("q3"), ref("old"), ref("lora")]);
    for (const option of localModelOptions(rows.localModels(), REASON)) expect(option).not.toHaveProperty("unavailable");
    expect(downloadableTenantRow(ref("q3"))?.ref).toBe(ref("q3"));
    expect(isUnsupportedTenantModel("local/bfi/tenant-unknown")).toBe(false);
  });

  it("regression: a stage neither routes to it nor offers its download, even when its files are here", async () => {
    const rows = await install([gguf("ll", "llama"), adapter("lora", "ll")], true);
    expect(rows.routing()).toEqual([]);
    const offer = vi.fn();
    expect(decideTenantStageModel("code", undefined, { entries: rows.routing, isReady: () => true, offer, postSpan: vi.fn() })).toBeUndefined();
    expect(offer).not.toHaveBeenCalled();
  });

  it("regression: a picked one downloads nothing: Hybrid answers with Auto and says why", async () => {
    await install([gguf("ll", "llama")]);
    const store = provisioner();
    const pick = { model: ref("ll"), inferenceMode: "hybrid" as const };
    expect(await routeTenantPick(pick, { turn: true })).toEqual({ ...pick, pickUnavailable: { model: ref("ll"), detail: REASON } });
    expect(store.status).not.toHaveBeenCalled();
    expect(store.download).not.toHaveBeenCalled();
  });

  it("regression: the Download action refuses it with the reason, and the provisioner knows no such row", async () => {
    await install([gguf("ll", "llama"), gguf("q3", "qwen3")]);
    const store = provisioner();
    const warn = vi.fn();
    const ports = { isUnsupported: isUnsupportedTenantModel, ensureModel: (r: string) => hostModelProvisioner.ensureModel(r), warn };
    expect(await downloadNamedModel(ref("ll"), ports)).toBe("no-fit");
    expect(warn).toHaveBeenCalledExactlyOnceWith(REASON);
    expect(await hostModelProvisioner.ensureModel(ref("ll"))).toBe("no-fit");
    expect(store.download).not.toHaveBeenCalled();
    expect(await downloadNamedModel(ref("q3"), ports)).toBe("downloaded");
    expect(store.download).toHaveBeenCalledTimes(1);
  });
});
