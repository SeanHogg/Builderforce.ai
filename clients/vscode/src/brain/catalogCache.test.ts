import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { BENCH_READ_ONLY_PROMPT } from "@builderforce/pipeline-bench/driver-kit";
import { scriptedBenchModel } from "@builderforce/pipeline-bench/scripted-model";
import { vscodeBenchDriver } from "./benchDriver";
import { runToolCatalog } from "./runToolCatalog";

describe("workspace catalog inputs", () => {
  it("regression: warm builds keep the order and bind project tools afresh", async () => {
    const onCatalogCache = vi.fn();
    const build = (projectId: number) => runToolCatalog({
      root: "/repo", projectId, onCatalogCache,
      accountTools: async () => ({
        cognitionTools: [], platformTools: [],
        projectWorkspaceTools: [{
          name: "project", description: "", parameters: {}, mutating: false, execute: async () => String(projectId),
        }],
      }),
    });
    const first = await build(1);
    const second = await build(2);
    expect(onCatalogCache.mock.calls).toEqual([[false], [true]]);
    const hash = (tools: typeof first) => createHash("sha256").update(tools.map(t => t.name).join(",")).digest("hex");
    expect(hash(second)).toBe(hash(first));
    expect(await second.find(t => t.name === "project")!.execute({}, "/repo")).toBe("2");
  });

  it("reports warm builds and final tool count through the host span", async () => {
    const run = () => vscodeBenchDriver.start(BENCH_READ_ONLY_PROMPT, scriptedBenchModel(), new AbortController().signal);
    await run();
    const { workflow } = await run();
    const catalog = workflow.find(m => m.operation === "host_tool_catalog" && m.status === "completed");
    expect(catalog?.counters?.cacheHit).toBe(1);
    expect(catalog?.counters?.tools).toBeGreaterThan(0);
  });
});
