import { beforeEach, expect, it, vi } from "vitest";
import { BFI_PREWARM_REF } from "@seanhogg/builderforce-brain-embedded";
import { prepareEditorModel } from "./prepareEditorModel";

const state = vi.hoisted(() => ({
  enabled: true, localFirst: true, engine: "auto", mode: "hybrid",
  choice: {} as { model?: string; routingMode?: string },
}));
vi.mock("../gateway/gateway", () => ({ getLocalModelsConfig: () => state }));
vi.mock("./modelState", () => ({ pickedChoice: () => state.choice }));
vi.mock("./inferenceModeSetting", () => ({ currentInferenceMode: () => state.mode }));
vi.mock("./localModels", () => ({
  allowsAutomaticEngine: (config: typeof state, provider: string) => config.engine === "auto" || config.engine === provider,
}));
beforeEach(() => {
  Object.assign(state, { enabled: true, localFirst: true, engine: "auto", mode: "hybrid", choice: {} });
});

it("regression: only one native or webview BFI worker receives a warmup", async () => {
  const prewarm = vi.fn();
  expect(await prepareEditorModel({ native: false, prewarm })).toBe(false);
  expect(prewarm).not.toHaveBeenCalled();
  expect(await prepareEditorModel({ native: true, prewarm })).toBe(true);
  expect(prewarm).toHaveBeenCalledExactlyOnceWith(false);
  state.choice = { model: BFI_PREWARM_REF };
  state.mode = "specific";
  expect(await prepareEditorModel({ native: true, prewarm })).toBe(true);
  expect(prewarm).toHaveBeenLastCalledWith(true);
});

it.each([
  { enabled: false }, { localFirst: false }, { engine: "ollama" }, { mode: "specific" },
  { choice: { model: "other" } }, { choice: { routingMode: "byo_pool" } },
])("regression: an ineligible route starts neither engine %j", async patch => {
  Object.assign(state, patch);
  const prewarm = vi.fn();
  for (const native of [true, false]) expect(await prepareEditorModel({ native, prewarm })).toBe(true);
  expect(prewarm).not.toHaveBeenCalled();
});
