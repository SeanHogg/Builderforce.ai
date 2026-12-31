/**
 * `LOADABLE_GGUF_ARCHITECTURES` against the REAL vendored engine (`packages/bfi-node`), asked with
 * the `support()` call the extension host makes. It fails when the list and the engine disagree.
 *
 * CI must load the addon and compare both backend lists. A developer without a working
 * addon may skip, but a loaded addon must always report its supported families.
 */
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import { expect, it } from "vitest";
import { LOADABLE_GGUF_ARCHITECTURES } from "@builderforce/model-artifact";
import { addonFileName, loadBfiNode, type BfiSupport } from "@seanhogg/bfi-node";

const addon = path.join(path.dirname(createRequire(import.meta.url).resolve("@seanhogg/bfi-node")), addonFileName());

/** The vendored engine's own answer, or why this machine cannot ask it. In CI an addon that is there must answer. */
async function askEngine(
  file = addon,
  inCi = !!process.env["CI"],
  ask: (path: string) => Promise<BfiSupport> = (path) => loadBfiNode(path).BfiEngine.support(),
): Promise<BfiSupport | string> {
  if (!existsSync(file)) {
    const reason = `no vendored addon for this platform (${addonFileName()})`;
    if (inCi) throw new Error(reason);
    return reason;
  }
  try {
    return await ask(file);
  } catch (error) {
    if (inCi) throw new Error(`the vendored addon ${file} is there but does not answer support()`, { cause: error });
    return `the vendored addon does not load here: ${String(error)}`;
  }
}

it("regression: missing or broken addons fail CI and explain local skips", async () => {
  const broken = async (): Promise<BfiSupport> => { throw new Error("bad image"); };
  const present = import.meta.filename;
  await expect(askEngine(present, true, broken)).rejects.toThrow("does not answer support()");
  expect(await askEngine(present, false, broken)).toContain("bad image");
  await expect(askEngine(`${present}.absent`, true, broken)).rejects.toThrow("no vendored addon");
  expect(await askEngine(`${present}.absent`, false, broken)).toContain("no vendored addon");
});

it("the vendored addon reports the shared CPU families and only Qwen3 on supported WebGPU", async (ctx) => {
  const notCompared = (reason: string): never => {
    if (process.env["CI"]) throw new Error(reason);
    console.warn(`[loadable architectures] NOT COMPARED: ${reason}`);
    return ctx.skip(`NOT COMPARED: ${reason}`);
  };
  const support = await askEngine();
  if (typeof support === "string") return notCompared(support);

  const { cpu, webgpu } = support.backends;
  expect(cpu.supported).toBe(true);
  expect(Array.isArray(cpu.architectures)).toBe(true);
  expect([...cpu.architectures].sort()).toEqual([...LOADABLE_GGUF_ARCHITECTURES].sort());
  expect(webgpu.supported).toBe(support.supported);
  expect(webgpu.architectures).toEqual(webgpu.supported ? ["qwen3"] : []);

  // Mamba-130M keeps one fixed recurrent state, independent of the number of tokens.
  const { BfiEngine } = loadBfiNode(addon);
  const shape = { layers: 24, recurrentLayers: 24, recurrentLayerBytes: 116_736, trainedContext: 2048, kvHeads: 0, headDim: 0 };
  const kvBudgetBytes = shape.recurrentLayers * shape.recurrentLayerBytes;
  expect(BfiEngine.contextFor({ ...shape, backend: "cpu", kvBudgetBytes })).toBe(shape.trainedContext);
  expect(BfiEngine.contextFor({ ...shape, backend: "cpu", kvBudgetBytes: kvBudgetBytes - 1 })).toBe(0);
  expect(BfiEngine.contextFor({ ...shape, backend: "webgpu", kvBudgetBytes })).toBe(0);
}, 60_000);
