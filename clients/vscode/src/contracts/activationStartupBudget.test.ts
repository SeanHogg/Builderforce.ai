import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startupBytes } from "../../scripts/hostChunks.mjs";

/**
 * REL-16 (VSIX slice): The host entry loads every chunk in `out/host-startup.json` before the runtime's `activate` runs on
 * `onStartupFinished`. A static import that pulls a heavy module back into startup must fail here, not slow every window.
 *
 * Set the budget to the bytes `await startupBytes("out")` measures after `node esbuild.mjs --production` (minified) plus 10%,
 * rounded up to 16 KiB, and record that measurement and its date here. Run against a clean production build. Raise it
 * only with a measured reason. NOT YET MEASURED: the 2026-12-17 production build could not resolve the pinned
 * `@seanhogg/builderforce-brain-embedded` and `@seanhogg/builderforce-memory/knowledge` packages, so the gate skips by name.
 */
const ACTIVATION_STARTUP_BUDGET_BYTES: number | null = null;
const KIB = 1024;

const OUT = path.resolve(__dirname, "../../out");
const MANIFEST = "host-startup.json";
const built = fs.existsSync(path.join(OUT, MANIFEST));

function expectWithinBudget(bytes: number, budget: number) {
  expect(bytes).toBeLessThanOrEqual(budget);
}

describe("the activation startup set", () => {
  it.skipIf(!built || ACTIVATION_STARTUP_BUDGET_BYTES === null)(`regression: startup chunks stay within budget (skipped if out/${MANIFEST} is missing or the budget is unmeasured, run \`node esbuild.mjs --production\`)`, async () => {
    expectWithinBudget((await startupBytes(OUT)).bytes, ACTIVATION_STARTUP_BUDGET_BYTES ?? 0);
  });
});

describe("startup byte fixtures", () => {
  const entry = "extension.js";
  const runtime = "host-runtime.js";
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(tmpdir(), "bf-startup-budget-"));
    fs.writeFileSync(path.join(dir, entry), "x".repeat(100));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  function writeManifest(order: unknown) {
    fs.writeFileSync(path.join(dir, MANIFEST), JSON.stringify(order));
  }

  it("accepts the startup set at budget and rejects a 1 KiB regression", async () => {
    const budget = 300;
    fs.writeFileSync(path.join(dir, runtime), "y".repeat(200));
    fs.writeFileSync(path.join(dir, "host-lazy.js"), "z".repeat(5000));
    writeManifest([runtime]);
    const before = await startupBytes(dir);
    expect(before).toEqual({ files: [entry, runtime], bytes: budget });
    expectWithinBudget(before.bytes, budget);

    writeManifest([entry, runtime, runtime]);
    expect(await startupBytes(dir)).toEqual(before);
    fs.appendFileSync(path.join(dir, runtime), "y".repeat(KIB));
    const after = await startupBytes(dir);
    expect(after.bytes - before.bytes).toBe(KIB);
    expect(() => expectWithinBudget(after.bytes, budget)).toThrow();
  });

  it.each([
    { order: runtime }, { order: [] }, { order: [null] },
    { order: ["../outside.js"] }, { order: ["..\\outside.js"] }, { order: ["C:outside.js"] },
  ])("rejects invalid manifest $order", async ({ order }) => {
    writeManifest(order);
    await expect(startupBytes(dir)).rejects.toThrow(/JavaScript basenames/);
  });

  it("fails when a listed chunk is missing", async () => {
    writeManifest([runtime]);
    await expect(startupBytes(dir)).rejects.toMatchObject({ code: "ENOENT" });
  });
});
