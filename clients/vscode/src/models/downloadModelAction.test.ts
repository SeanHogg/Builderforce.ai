import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  window: { showWarningMessage: vi.fn() },
  commands: { registerCommand: vi.fn(() => ({ dispose() {} })) },
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)] ?? "")) },
}));

import { DOWNLOAD_MODEL_COMMAND, downloadModelButton, downloadModelMessage, downloadNamedModel } from "./downloadModelAction";

const ports = (outcome: string) => ({ ensureModel: vi.fn(async () => outcome as never), warn: vi.fn() });

describe("downloadNamedModel", () => {
  it("regression: asks the host provisioner for exactly the named ref", async () => {
    const p = ports("downloaded");
    expect(await downloadNamedModel("hf:acme/base", p)).toBe("downloaded");
    expect(p.ensureModel).toHaveBeenCalledWith("hf:acme/base");
    expect(p.warn).not.toHaveBeenCalled();
  });
  it("regression: says so when this host has no engine or the ref is unknown", async () => {
    const none = ports("unavailable");
    await downloadNamedModel("a", none);
    expect(none.warn).toHaveBeenCalledWith(expect.stringContaining("a"));
    const unknown = ports("no-fit");
    await downloadNamedModel("b", unknown);
    expect(unknown.warn).toHaveBeenCalledWith(expect.stringContaining("b"));
  });
  it("regression: failed/cancelled are the provisioner's own UI to report - no second toast", async () => {
    const p = ports("failed");
    await downloadNamedModel("a", p);
    expect(p.warn).not.toHaveBeenCalled();
  });
  it("regression: a provisioner that rejects is said with its reason and answers failed, never escapes", async () => {
    const p = { ensureModel: vi.fn(async () => { throw new Error("store locked"); }), warn: vi.fn() };
    expect(await downloadNamedModel("hf:acme/base", p)).toBe("failed");
    expect(p.warn).toHaveBeenCalledWith("Could not download hf:acme/base: store locked");
  });
  it("regression: a request without a ref is refused with a message, never a download", async () => {
    const p = ports("downloaded");
    expect(await downloadNamedModel(undefined, p)).toBe("invalid");
    expect(p.ensureModel).not.toHaveBeenCalled();
    expect(p.warn).toHaveBeenCalledTimes(1);
  });
});

describe("native chat rendering", () => {
  it("regression: the sentence names the ref and the button runs the command with it", () => {
    expect(downloadModelMessage({ kind: "adapter_base_missing", model: "hf:acme/base" })).toContain("hf:acme/base");
    expect(downloadModelButton({ model: "hf:acme/base" })).toEqual({ title: "Download hf:acme/base", command: DOWNLOAD_MODEL_COMMAND, arguments: ["hf:acme/base"] });
  });
  it("regression: no ref ⇒ no button", () => {
    expect(downloadModelButton({})).toBeUndefined();
  });
  it("regression: a missing base no download can fetch is named by its label, never an empty name, and offers no button", () => {
    const action = { kind: "adapter_base_missing" as const, label: "tenant/42" };
    const message = downloadModelMessage(action);
    expect(message).toContain("tenant/42");
    expect(message).not.toContain("model  this");
    expect(downloadModelButton(action)).toBeUndefined();
  });
  it("regression: a base that cannot be downloaded here never says \"Download it to continue\"", () => {
    const message = downloadModelMessage({ kind: "adapter_base_missing", label: "tenant/42" });
    expect(message).toBe("The base model tenant/42 this adapter was trained on is not on this device, and it cannot be downloaded here. Install it, then try again.");
    expect(message).not.toContain("Download it");
  });
});
