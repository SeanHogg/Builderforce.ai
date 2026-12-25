/**
 * `LOADABLE_GGUF_ARCHITECTURES` against the REAL vendored engine (`packages/bfi-node`), asked with
 * the `support()` call the extension host makes. It fails when the list and the engine disagree.
 *
 * It never passes without having compared: where there is nothing to compare, the test is SKIPPED and
 * the reason is printed. `packages/bfi-web` (the wasm) needs a browser and is not asked here.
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

/** The vendored engine's own answer, or why this machine cannot ask it. */
async function askEngine(): Promise<BfiSupport | string> {
  if (!existsSync(addon)) return `no vendored addon for this platform (${addonFileName()})`;
  try {
    return await loadBfiNode(addon).BfiEngine.support();
  } catch (error) {
    return `the vendored addon does not load here: ${String(error)}`;
  }
}

it("the shared list is exactly what the vendored engine reports it loads", async (ctx) => {
  const notCompared = (reason: string): never => {
    console.warn(`[loadable architectures] NOT COMPARED: ${reason}`);
    return ctx.skip(`NOT COMPARED: ${reason}`);
  };
  const support = await askEngine();
  if (typeof support === "string") return notCompared(support);

  const backends: Record<string, Backend> = support.backends;
  const usable = Object.entries(backends).filter(([, backend]) => backend.supported);
  if (!usable.some(([, backend]) => backend.architectures)) {
    return notCompared("the vendored build does not report support().backends.*.architectures yet; re-vendor packages/bfi-node");
  }
  const expected = [...LOADABLE_GGUF_ARCHITECTURES].sort();
  for (const [name, { architectures }] of usable) expect([...(architectures ?? [])].sort(), name).toEqual(expected);
}, 60_000);
