/**
 * regression: the hosts whose run state IS read back never declare `durable: false` on their RunStore. A store that keeps nothing
 * is handed only the terminal checkpoint (`savesAt`), so flagging one of these by mistake would lose every tick's save and break
 * its resume. These stores are built inside their hosts' closures, so the guard reads each one's literal from its source.
 *
 * - cloud (`cloudAdapter.ts`): its own `save` is a no-op, but it is a durable host. The Durable Object runs one step per alarm tick,
 *   and the bench's durable-restore pair reads that tick's `store_save`. Flagging it would save nothing.
 * - the workforce's env-host store (`workforce.ts`) and its bench driver's (`benchDriver.ts`): `load()` returns the last saved state.
 *
 * The workforce's IndexedDB `checkpointStore` (`browser.ts`) is a WorkforceStore of the workforce's own snapshot, never a RunStore
 * handed to a run; its `durable` option is the browser storage's, not this flag. An env host store with its own `load` keeps its
 * saves through the host's wrapper: `createEnvAgentHost.storeDurability.test.ts`.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

/** The object literal that starts at the first `{` after `anchor` in `file`, braces balanced. */
function literalAfter(file: string, anchor: string): string {
  const source = readFileSync(join(REPO, file), "utf8");
  const at = source.indexOf(anchor);
  if (at < 0) throw new Error(`${file}: "${anchor}" not found`);
  const open = source.indexOf("{", at + anchor.length - 1);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}" && --depth === 0) return source.slice(open, i + 1);
  }
  throw new Error(`${file}: unbalanced literal after "${anchor}"`);
}

const DURABLE_STORES = [
  { host: "cloud", file: "api/src/application/runtime/cloudAdapter.ts", anchor: "store: {" },
  { host: "workforce env host", file: "packages/agent-workforce/src/workforce.ts", anchor: "store: () => {" },
  { host: "workforce bench driver", file: "packages/agent-workforce/src/benchDriver.ts", anchor: "store: () => ({" },
] as const;

describe("durable RunStores never declare durable: false", () => {
  it.each(DURABLE_STORES)("$host ($file)", ({ file, anchor }) => {
    const literal = literalAfter(file, anchor);
    expect(literal).toMatch(/\bload\b/);
    expect(literal).toMatch(/\bsave\b/);
    expect(literal).not.toMatch(/\bdurable\s*:/);
  });
});
