import { expect, it } from "vitest";
import { memoryWorkspaceFs } from "./memoryWorkspaceFs.js";
import { walkWorkspace } from "./workspaceList.js";

it("overlaps only opted-in listings and applies caps and errors in breadth-first order", async () => {
  const base = memoryWorkspaceFs(Object.fromEntries(["a", "b", "c", "d", "e"].map(dir => [dir + "/x.ts", ""])));
  async function run(parallelList: boolean, maxFiles: number) {
    const errors: string[] = [], started: string[] = [];
    let active = 0, peak = 0;
    const result = await walkWorkspace({
      ...base, parallelList,
      async *list(dir, options) {
        started.push(dir);
        peak = Math.max(peak, ++active);
        try {
          if (dir === "a") await Promise.resolve();
          if (dir === "b" || dir === "d") throw new Error(dir);
          yield* base.list(dir, options);
        } finally { active--; }
      },
    }, { start: "", dirFilter: () => true, maxFiles, maxDirs: 3, onError: dir => errors.push(dir) });
    return { result, errors, started, peak };
  }
  for (const cap of [1, 10]) {
    const serial = await run(false, cap), parallel = await run(true, cap);
    expect(serial.peak).toBe(1);
    expect(parallel.peak).toBe(2);
    expect(parallel.result).toEqual(serial.result);
    expect(parallel.errors).toEqual(cap === 1 ? [] : ["b"]);
    expect(parallel.started).toEqual(cap === 1 ? ["", "a", "b"] : ["", "a", "b", "c"]);
  }
});
