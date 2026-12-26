import { beforeEach, expect, it, vi } from "vitest";

const { updateConfig } = vi.hoisted(() => ({ updateConfig: vi.fn() }));

vi.mock("../config/logging.js", () => ({ logConfigUpdated: vi.fn() }));
vi.mock("./models/shared.js", () => ({
  applyDefaultModelPrimaryUpdate: (params: { modelRaw: string; field: string }) => ({
    agents: { defaults: { [params.field]: { primary: `resolved/${params.modelRaw}` } } },
  }),
  updateConfig,
}));

import { modelsSetCommand, modelsSetImageCommand } from "./models/set.js";

beforeEach(() => {
  updateConfig.mockReset();
  updateConfig.mockImplementation(async (mutate: (cfg: object) => object) => mutate({}));
});

it.each([
  [modelsSetCommand, "Default model: resolved/m1"],
  [modelsSetImageCommand, "Image model: resolved/m1"],
])("regression: each set command updates and reports its own field", async (command, line) => {
  const runtime = { log: vi.fn(), error: vi.fn(), exit: vi.fn() };
  await command("m1", runtime);
  expect(runtime.log).toHaveBeenCalledWith(line);
});
