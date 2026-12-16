import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { BenchTarget } from "./analyze.js";
import { REPO } from "./cli.test-util.js";

const targets = (JSON.parse(readFileSync(join(REPO, "packages", "pipeline-bench", "src", "benchTargets.json"), "utf8")) as { surfaces: Record<string, BenchTarget> }).surfaces;

describe("benchTargets.json", () => {
  it.each(Object.entries(targets))("regression: the %s suite file exists where the CLI runs it (its package dir + suite)", (_surface, target) => {
    // The CLI spawns vitest with cwd `<repo>/<dir>` and the suite path relative to it: a moved suite would run nothing.
    expect(existsSync(join(REPO, target.dir, target.suite))).toBe(true);
  });
});
