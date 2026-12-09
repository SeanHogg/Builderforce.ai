/**
 * The full tier turns a check that THROWS into an "unavailable" record carrying the error —
 * never a silently empty set and never a pass (the codebase rule: a catch reports).
 */
import { createHash } from "crypto";
import { describe, expect, it } from "vitest";
import { createVerifyCache } from "./cache";
import { runFullTier } from "./fullTier";
import type { CheckRecord } from "./types";

const FILE = "/ws/pkg/a.ts";
const CONTENT = "export const a = 1;\n";

function deps(over: { diagnostics?: () => Promise<CheckRecord | null> } = {}) {
  const cache = createVerifyCache<readonly CheckRecord[]>();
  return {
    cache,
    value: {
      root: "/ws",
      cache,
      readText: async (p: string) => (p.endsWith("package.json") ? '{"scripts":{"typecheck":"tsc --noEmit"}}' : p === FILE ? CONTENT : null),
      listDir: async () => [],
      diagnostics: over.diagnostics ?? (async () => null),
      shell: () => ({ runFor: async (): Promise<{ exitCode?: number }> => { throw new Error("spawn EPERM"); } }),
    },
  };
}

describe("runFullTier", () => {
  it("regression: a throwing typecheck is an unavailable record carrying the error, never an empty set or a pass", async () => {
    const { value, cache } = deps();
    const out = await runFullTier([FILE], value);
    const typecheck = out.get(FILE)?.find((r) => r.kind === "typecheck");
    expect(typecheck?.outcome).toBe("unavailable");
    expect(typecheck?.findings.join(" ")).toMatch(/spawn EPERM/);
    // An environment fault is retried on the next call, not cached as the file's answer.
    // Keyed exactly as `runFullTier` keys it: (path, sha-256 of the file's bytes, "full").
    const hash = createHash("sha256").update(CONTENT, "utf8").digest("hex");
    expect(cache.get(FILE, hash, "full")).toBeUndefined();
  });

  it("regression: a throwing diagnostics provider is an unavailable diagnostics record, never a pass", async () => {
    const { value } = deps({ diagnostics: async () => { throw new Error("lsp down"); } });
    const out = await runFullTier([FILE], value);
    const diagnostics = out.get(FILE)?.find((r) => r.kind === "diagnostics");
    expect(diagnostics?.outcome).toBe("unavailable");
    expect(diagnostics?.findings.join(" ")).toMatch(/lsp down/);
  });
});
