import { describe, expect, it } from "vitest";
import { CONTEXT_PREFETCH_ROWS } from "@builderforce/agent-tools/prefetch/index.js";
import { onPremPrefetchPort } from "./onprem-prefetch-port.js";

describe("the on-prem PreFetch registry: context rows", () => {
  it("registers every shared context row that declares the onprem surface", () => {
    const ids = onPremPrefetchPort(process.cwd()).registry.map((a) => a.id);
    for (const row of CONTEXT_PREFETCH_ROWS.filter((r) => r.surfaces.includes("onprem"))) expect(ids).toContain(row.id);
  });

  it("regression: every registered context row has an executor on the port", () => {
    const port = onPremPrefetchPort(process.cwd());
    const ids = port.registry.map((a) => a.id);
    for (const row of CONTEXT_PREFETCH_ROWS.filter((r) => ids.includes(r.id))) expect(port.executors[row.id]).toBeDefined();
  });
});
