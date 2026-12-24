import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { benchRun } from "./benchRun.test-util.js";
import { main } from "./cli.js";
import { ports } from "./cli.test-util.js";
import { buildReport } from "./report.js";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

/** A bench-report.json in a temp dir, with one cell whose repeats took `ends` ms end to end. */
function reportFile(dir: string, name: string, ends: number[], extra: Record<string, unknown> = {}): string {
  const report = buildReport("replay", ends.map((endToEndMs) => ({ run: benchRun({ endToEndMs }), drift: [] })));
  writeFileSync(join(dir, name), JSON.stringify({ ...report, breaches: [], newFindings: [], ...extra }));
  return name;
}

async function compare(args: (dir: string) => string[]) {
  const dir = mkdtempSync(join(tmpdir(), "bench-compare-"));
  dirs.push(dir);
  const lines: string[] = [];
  const { p, runs } = ports(dir, () => {}, 0, { log: (line) => { lines.push(line); } });
  const code = await main(["compare", ...args(dir)], p);
  return { code, lines, runs };
}

describe("regression: bench compare", () => {
  it("exits 0 on an improvement, runs no suite, and prints the decision then a table", async () => {
    const { code, lines, runs } = await compare((d) => ["--before", reportFile(d, "b.json", [100, 110, 120]), "--after", reportFile(d, "a.json", [90, 95, 99])]);
    expect(code).toBe(0);
    expect(runs).toEqual([]);
    expect(JSON.parse(lines[0]!)).toMatchObject({ next: "accept", matched: 1, unmeasured: [] });
    expect(lines[1]).toContain("| cell_p50_ms |");
  });

  it("exits 1 on a regression with repair rounds left, 2 when none remain", async () => {
    const files = (d: string) => ["--before", reportFile(d, "b.json", [100]), "--after", reportFile(d, "a.json", [150])];
    expect((await compare(files)).code).toBe(1);
    expect((await compare((d) => [...files(d), "--remaining", "0"])).code).toBe(2);
  });

  it("exits 2 when nothing could be measured or the input is invalid", async () => {
    // No matched cell and no verdict fields: nothing measured is never a pass.
    const empty = (d: string) => { writeFileSync(join(d, "e.json"), JSON.stringify({ schemaVersion: 1, mode: "replay", cells: [] })); return "e.json"; };
    expect((await compare((d) => ["--before", empty(d), "--after", empty(d)])).code).toBe(2);
    expect((await compare((d) => ["--before", reportFile(d, "b.json", [100])])).code).toBe(2);
    expect((await compare((d) => { writeFileSync(join(d, "x.json"), "{}"); return ["--before", "x.json", "--after", reportFile(d, "a.json", [1])]; })).code).toBe(2);
    expect((await compare((d) => ["--before", reportFile(d, "b.json", [100]), "--after", reportFile(d, "a.json", [90]), "--remaining", "-1"])).code).toBe(2);
  });
});
