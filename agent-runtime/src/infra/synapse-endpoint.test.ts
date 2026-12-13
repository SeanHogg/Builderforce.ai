import { expect, it, vi } from "vitest";
import { readSynapseEndpoint } from "./synapse-endpoint.js";

const debug = vi.hoisted(() => vi.fn());
vi.mock("../logging/subsystem.js", () => ({ createSubsystemLogger: () => ({ debug }) }));
vi.mock("node:fs/promises", async (original) => ({
  ...(await original<typeof import("node:fs/promises")>()),
  readFile: async () => "{",
}));

it("regression: invalid Synapse discovery reports the parse error and returns no endpoint", async () => {
  await expect(readSynapseEndpoint()).resolves.toBeNull();
  expect(debug).toHaveBeenCalledWith(expect.stringContaining("SyntaxError"));
});
