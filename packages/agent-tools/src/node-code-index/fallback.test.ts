import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { benchmarkWorkspaceCodeIndex } from "./index.js";

it("regression: a failed vector build reports the fallback and preserves lexical results", async () => {
  const root = await mkdtemp(join(tmpdir(), "code-index-fallback-"));
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    await writeFile(join(root, "bill.ts"), "export const invoice = 1;");
    const index = await benchmarkWorkspaceCodeIndex({
      root,
      files: { listFiles: async () => ({ ok: true, paths: ["bill.ts"] }) },
      embedder: { fingerprint: "test", dims: 2, embed: async () => { throw new Error("private input"); } },
    });
    expect((await index.search("invoice", 1)).results?.[0]?.path).toBe("bill.ts");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("vector build"));
    expect(JSON.stringify(warn.mock.calls)).not.toContain("private input");
  } finally {
    warn.mockRestore();
    await rm(root, { recursive: true, force: true });
  }
});
