import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  lancedbFingerprint,
  readStoredFingerprint,
  reembedRows,
  storeIsStale,
  writeStoredFingerprint,
} from "./fingerprint.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-lancedb-"));
  dirs.push(dir);
  return dir;
};

describe("memory-lancedb fingerprint", () => {
  it("is the hosted chain link's fingerprint at the measured width", () => {
    expect(lancedbFingerprint("text-embedding-3-small", 1536)).toBe(
      "emb1|openai|text-embedding-3-small|r1|1536|vendor|raw",
    );
  });

  it("round-trips beside the table; a store with none reads undefined", async () => {
    const dir = tempDir();
    expect(await readStoredFingerprint(dir)).toBeUndefined();
    await writeStoredFingerprint(dir, lancedbFingerprint("text-embedding-3-small", 1536));
    expect(await readStoredFingerprint(dir)).toBe("emb1|openai|text-embedding-3-small|r1|1536|vendor|raw");
  });

  it("regression: a store with no recorded fingerprint, or another model or width, is stale and re-embeds", () => {
    const current = lancedbFingerprint("text-embedding-3-small", 1536);
    expect(storeIsStale(undefined, current)).toBe(true);
    expect(storeIsStale(lancedbFingerprint("text-embedding-3-large", 3072), current)).toBe(true);
    expect(storeIsStale(lancedbFingerprint("text-embedding-3-small", 1024), current)).toBe(true);
    expect(storeIsStale(current, current)).toBe(false);
  });

  it("re-embeds every row from its text and keeps the rest of the row", async () => {
    const rows = [
      { id: "a", text: "alpha", vector: [9], importance: 0.7 },
      { id: "b", text: "beta", vector: [9], importance: 0.2 },
    ];
    const out = await reembedRows(rows, async (t) => [t.length, 0, 0]);
    expect(out).toEqual([
      { id: "a", text: "alpha", vector: [5, 0, 0], importance: 0.7 },
      { id: "b", text: "beta", vector: [4, 0, 0], importance: 0.2 },
    ]);
  });
});
