import { beforeEach, describe, expect, it, vi } from "vitest";

const show = vi.hoisted(() => vi.fn());
const getModels = vi.hoisted(() => vi.fn());
const probed = vi.hoisted(() => ({ models: [] as Array<{ ref: string }> }));

vi.mock("vscode", () => ({
  window: { showWarningMessage: show },
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
  workspace: { getConfiguration: () => ({ get: () => undefined }), onDidChangeConfiguration: () => ({ dispose() {} }) },
}));
vi.mock("../gateway/gateway", () => ({ getModels, SECRET_KEY: "k" }));
vi.mock("../models/localModels", () => ({ lastProbedLocalModels: () => probed.models }));
vi.mock("../models/modelChoiceLabels", async () => {
  const { DEFAULT_MODEL_CHOICE_LABELS } = await import("@seanhogg/builderforce-brain-embedded");
  return { modelChoiceLabels: () => DEFAULT_MODEL_CHOICE_LABELS };
});
vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));
vi.mock("./localAgentServices", () => ({ localAgentServices: () => ({ registry: { list: async () => [] } }) }));

import { agentFlowPorts, notifySameModelReview, readByoModelIds } from "./agentFlowRunPorts";

beforeEach(() => {
  show.mockReset();
  getModels.mockReset();
  probed.models = [];
});

describe("notifySameModelReview", () => {
  it("regression: shows the localized warning naming the model (once per owner run is the shared flow state's rule)", () => {
    notifySameModelReview("owner/model");
    expect(show).toHaveBeenCalledTimes(1);
    expect(show.mock.calls[0]![0]).toContain("owner/model");
    expect(show.mock.calls[0]![0]).toContain("not a second opinion");
  });
});

describe("readByoModelIds", () => {
  it("regression: derives the ids through the shared options function, never a local login's", async () => {
    getModels.mockResolvedValue({ byo: { models: [{ id: "claude-sonnet-5-5", vendor: "anthropic" }] } });
    expect([...(await readByoModelIds({} as never))]).toEqual(["claude-sonnet-5-5"]);
  });

  it("a failed read answers an empty set", async () => {
    getModels.mockRejectedValue(new Error("offline"));
    expect((await readByoModelIds({} as never)).size).toBe(0);
  });
});

describe("agentFlowPorts", () => {
  it("regression: the on-device models of the last probe ride the run, so a signed-out reviewer can run on another one", async () => {
    probed.models = [{ ref: "local/bfi/a" }, { ref: "local/bfi/b" }];
    const ports = agentFlowPorts({ secrets: {} } as never);
    expect(await ports.localModels!.read()).toEqual(["local/bfi/a", "local/bfi/b"]);
  });

  it("regression: a hosted login runtime the probe lists (Kimi Code) is not an on-device model", async () => {
    probed.models = [{ ref: "local/bfi/a" }, { ref: "local/kimi-code/k" }];
    const ports = agentFlowPorts({ secrets: {} } as never);
    expect(await ports.localModels!.read()).toEqual(["local/bfi/a"]);
  });
});
