import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MIN_BENCH_PAIRS } from "@builderforce/agent-tools/run-delta";
import { benchRun } from "./benchRun.test-util.js";
import { main } from "./cli.js";
import { ports } from "./cli.test-util.js";
import { buildReport } from "./report.js";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

const CELLS = MIN_BENCH_PAIRS + 2;
/** Cell i's end-to-end time before any change: a steady level with a little spread across cells. */
const baseline = Array.from({ length: CELLS }, (_, i) => 100 + (i % 3));

/** A bench-report.json with one cell per value (`p0`, `p1`, ...), each a single repeat that took that many ms. */
function reportFile(dir: string, name: string, ends: readonly number[]): string {
  const records = ends.map((endToEndMs, i) => ({ run: benchRun({ promptId: `p${i}`, endToEndMs }), drift: [] }));
  writeFileSync(join(dir, name), JSON.stringify({ ...buildReport("replay", records), breaches: [], newFindings: [] }));
  return name;
}

async function compare(before: readonly number[], after: readonly number[]) {
  const dir = mkdtempSync(join(tmpdir(), "bench-compare-paired-"));
  dirs.push(dir);
  const lines: string[] = [];
  const { p } = ports(dir, () => {}, 0, { log: (line) => { lines.push(line); } });
  const code = await main(["compare", "--before", reportFile(dir, "b.json", before), "--after", reportFile(dir, "a.json", after)], p);
  return { code, decision: JSON.parse(lines[0]!) as { next: string; results: { name: string; met: boolean; paired?: string; delta: number }[] } };
}

describe("regression: bench compare decides timings through paired statistics", () => {
  it("identical sample sets with small jitter exit 0, even though the raw p50 rose", async () => {
    const jittered = baseline.map((v) => v + 1);
    const { code, decision } = await compare(baseline, jittered);
    const cell = decision.results.find((r) => r.name === "cell_p50_ms")!;
    // The level comparison alone would call +1 ms a regression; the paired statistics read it as noise.
    expect(cell.delta).toBeGreaterThan(0);
    expect(cell).toMatchObject({ met: true, paired: "within-noise" });
    expect(code).toBe(0);
  });

  it("a clear 2x slowdown exits 1", async () => {
    const { code, decision } = await compare(baseline, baseline.map((v) => v * 2));
    expect(decision.results.find((r) => r.name === "cell_p50_ms")).toMatchObject({ met: false, paired: "slower" });
    expect(decision.next).toBe("repair");
    expect(code).toBe(1);
  });

  it("a clear 2x speed-up is an improvement, not noise", async () => {
    const { code, decision } = await compare(baseline, baseline.map((v) => v / 2));
    expect(decision.results.find((r) => r.name === "cell_p50_ms")).toMatchObject({ met: true, paired: "faster" });
    expect(code).toBe(0);
  });
});
