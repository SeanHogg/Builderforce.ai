/**
 * `LOADABLE_GGUF_ARCHITECTURES` against the REAL vendored engine (`packages/bfi-node`), asked with
 * the `support()` call the extension host makes. It fails when the list and the engine disagree.
 *
 * It never passes without having compared. SKIPPED, with the reason printed: no addon is vendored for
 * this platform; the addon does not load on a developer's machine; the engine lists no families yet.
 * FAILED: in CI, an addon that is there and does not load or throws from `support()`.
 * `packages/bfi-web` (the wasm) needs a browser and is not asked here.
 */
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import { expect, it } from "vitest";
import { LOADABLE_GGUF_ARCHITECTURES } from "@builderforce/model-artifact";
import { addonFileName, loadBfiNode, type BfiSupport } from "@seanhogg/bfi-node";

/** `architectures` is newer than the vendored `index.d.ts`. */
type Backend = { supported: boolean; architectures?: readonly string[] };

const addon = path.join(path.dirname(createRequire(import.meta.url).resolve("@seanhogg/bfi-node")), addonFileName());

/** The vendored engine's own answer, or why this machine cannot ask it. In CI an addon that is there must answer. */
async function askEngine(
  file = addon,
  inCi = !!process.env["CI"],
  ask: (path: string) => Promise<BfiSupport> = (path) => loadBfiNode(path).BfiEngine.support(),
): Promise<BfiSupport | string> {
  if (!existsSync(file)) return `no vendored addon for this platform (${addonFileName()})`;
  try {
    return await ask(file);
  } catch (error) {
    if (inCi) throw new Error(`the vendored addon ${file} is there but does not answer support()`, { cause: error });
    return `the vendored addon does not load here: ${String(error)}`;
  }
}

it("regression: in CI an addon that is there but does not answer fails; a missing one, or a developer's machine, is a reason to skip", async () => {
  const broken = async (): Promise<BfiSupport> => { throw new Error("bad image"); };
  const present = import.meta.filename;
  await expect(askEngine(present, true, broken)).rejects.toThrow("does not answer support()");
  expect(await askEngine(present, false, broken)).toContain("bad image");
  expect(await askEngine(`${present}.absent`, true, broken)).toContain("no vendored addon");
});

it("the shared list is exactly what the vendored engine reports it loads", async (ctx) => {
  const notCompared = (reason: string): never => {
    console.warn(`[loadable architectures] NOT COMPARED: ${reason}`);
    return ctx.skip(`NOT COMPARED: ${reason}`);
  };
  const support = await askEngine();
  if (typeof support === "string") return notCompared(support);

  const backends: Record<string, Backend> = support.backends;
  const usable = Object.entries(backends).filter(([, backend]) => backend.supported);
  // TEMPORARY: the vendored addon predates `architectures`. Once packages/bfi-node is re-vendored with an
  // engine that reports it, a missing list must FAIL: delete this skip, and the comparison below does it.
  if (!usable.some(([, backend]) => backend.architectures)) {
    return notCompared("the vendored build does not report support().backends.*.architectures yet; re-vendor packages/bfi-node");
  }
  const expected = [...LOADABLE_GGUF_ARCHITECTURES].sort();
  for (const [name, { architectures }] of usable) expect([...(architectures ?? [])].sort(), name).toEqual(expected);
}, 60_000);
