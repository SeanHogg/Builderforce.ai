/** The bench workdir's verify timeout and the one suite location (pipeline-bench §4). */
import { describe, expect, it } from "vitest";
import { BENCH_SUITE_URL, benchFixtureRoot, benchWorkdir } from "./benchWorkdir.js";

describe("benchWorkdir", () => {
  it("regression: a verify that outlives its timeout is killed and reported, never left running or read as a fail", async () => {
    const workdir = await benchWorkdir(
      { id: "hang", fixture: "basic", accept: { verify: "node -e setTimeout(()=>{},60000)" } },
      { verifyTimeoutMs: 200 },
    );
    try {
      await expect(workdir.verify()).rejects.toThrow(/did not finish within 200 ms and was stopped/);
    } finally {
      await workdir.dispose();
    }
  });

  it("regression: a verify that exits non-zero is a fail, and one that exits zero a pass", async () => {
    const failing = await benchWorkdir({ id: "fail", fixture: "basic", accept: { verify: "node -e process.exit(3)" } });
    const passing = await benchWorkdir({ id: "pass", fixture: "basic", accept: { verify: "node -e 0" } });
    try {
      expect(await failing.verify()).toBe(false);
      expect(await passing.verify()).toBe(true);
    } finally {
      await failing.dispose();
      await passing.dispose();
    }
  });

  it("regression: the fixtures are located under the ONE suite location", () => {
    expect(BENCH_SUITE_URL.href.endsWith("/suite/")).toBe(true);
    expect(benchFixtureRoot({ fixture: "basic" }).endsWith("suite/fixtures/basic/")).toBe(true);
  });
});
