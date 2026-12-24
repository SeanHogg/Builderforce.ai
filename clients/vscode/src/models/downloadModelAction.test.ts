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
});
