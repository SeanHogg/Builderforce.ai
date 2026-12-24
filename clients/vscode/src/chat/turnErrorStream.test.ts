import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  l10n: { t: (s: string, ...args: unknown[]) => s.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
}));
vi.mock("../hostBfi/provision", () => ({ hostModelProvisioner: { ensureModel: vi.fn() } }));
vi.mock("../models/noLocalModelPrompt", () => ({
  streamNoLocalModel: (stream: { markdown(t: string): void }, kind = "no_local_model") => stream.markdown(`[remedies:${kind}]`),
}));
vi.mock("../platform/upgradeAction", () => ({ formatChatErrorVerdict: (message: string) => `verdict(${message})` }));

import { DOWNLOAD_MODEL_COMMAND } from "../models/downloadModelAction";
import { streamTurnError } from "./turnErrorStream";

function sink() {
  const out = { markdown: [] as string[], buttons: [] as unknown[] };
  return { out, stream: { markdown: (t: string) => void out.markdown.push(t), button: (b: unknown) => void out.buttons.push(b) } };
}

describe("streamTurnError — a failed turn in the native chat", () => {
  it("regression: model_not_downloaded with a ref says so and offers the Download {model} button", () => {
    const { out, stream } = sink();
    streamTurnError(stream as never, "model_not_downloaded: local/bfi/tenant-a1", { kind: "model_not_downloaded", model: "local/bfi/tenant-a1" } as never);
    expect(out.markdown.join("")).toContain("local/bfi/tenant-a1 is not downloaded on this device yet");
    expect(out.markdown.join("")).not.toContain("model_not_downloaded:");
    expect(out.buttons).toEqual([{ title: "Download local/bfi/tenant-a1", command: DOWNLOAD_MODEL_COMMAND, arguments: ["local/bfi/tenant-a1"] }]);
  });

  it("regression: adapter_base_missing names the base and offers to download IT", () => {
    const { out, stream } = sink();
    streamTurnError(stream as never, "adapter_base_missing: hf:acme/base", { kind: "adapter_base_missing", model: "hf:acme/base" } as never);
    expect(out.markdown.join("")).toContain("The base model hf:acme/base this adapter was trained on");
    expect(out.buttons).toEqual([{ title: "Download hf:acme/base", command: DOWNLOAD_MODEL_COMMAND, arguments: ["hf:acme/base"] }]);
  });

  it("a verdict that names no ref gets the sentence and no button", () => {
    const { out, stream } = sink();
    streamTurnError(stream as never, "model_not_downloaded", { kind: "model_not_downloaded" } as never);
    expect(out.markdown.join("")).toContain("This model is not downloaded on this device yet");
    expect(out.buttons).toEqual([]);
  });

  it("no_local_model / no_specific_model stream their remedies", () => {
    const { out, stream } = sink();
    streamTurnError(stream as never, "no_specific_model", { kind: "no_specific_model" } as never);
    expect(out.markdown).toEqual(["\n\n", "[remedies:no_specific_model]"]);
  });

  it("anything else is the error verdict", () => {
    const { out, stream } = sink();
    streamTurnError(stream as never, "boom", null);
    expect(out.markdown).toEqual(["\n\n**Error:** verdict(boom)\n"]);
    expect(out.buttons).toEqual([]);
  });
});
