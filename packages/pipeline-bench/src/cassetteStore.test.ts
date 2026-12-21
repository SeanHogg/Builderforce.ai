import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildCoreToolRegistry } from "@builderforce/agent-tools";
import { CASSETTE_DIR } from "./benchSuiteRunner.js";
import { renamedTools, type SurfaceProfile } from "./consistency.js";
import { CANONICAL_VOCABULARY } from "./contract.js";
import profileJson from "./surfaceProfile.json";
import { fileCassetteStore, memoryCassetteStore, type CassetteEntry } from "./cassetteStore.js";

const surfaceProfile = profileJson as SurfaceProfile;

const entry = (promptId: string, turn: string, lane = "main"): CassetteEntry => ({
  promptId, lane, turn, requestHashes: { cloud: "h" }, response: { text: "t", toolCalls: [], finishReason: "stop" },
});

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe("fileCassetteStore", () => {
  it("writes cassettes/<prompt>/<vocabulary>/<lane>/<turn>.json and reads them back", () => {
    const root = mkdtempSync(join(tmpdir(), "bench-cassette-"));
    dirs.push(root);
    const store = fileCassetteStore(root);
    store.write(entry("read-only", "0"));
    expect(store.read("read-only", "canonical", "main", "0")).toEqual({ ...entry("read-only", "0"), vocabulary: "canonical" });
    expect(existsSync(join(root, "read-only", "canonical", "main", "0.json"))).toBe(true);
    expect(store.read("read-only", "canonical", "main", "1")).toBeUndefined();
  });

  it("regression: a child lane (with its colon) is its own directory and its own ordinals", () => {
    const root = mkdtempSync(join(tmpdir(), "bench-cassette-"));
    dirs.push(root);
    const store = fileCassetteStore(root);
    store.write(entry("spawn-child", "0", "child:0"));
    expect(existsSync(join(root, "spawn-child", "canonical", "child_0", "0.json"))).toBe(true);
    expect(store.read("spawn-child", "canonical", "child:0", "0")).toEqual({ ...entry("spawn-child", "0", "child:0"), vocabulary: "canonical" });
    expect(store.read("spawn-child", "canonical", "main", "0")).toBeUndefined();
  });
});

describe("the committed read-only cassette", () => {
  it("is a live recording: contiguous turns from 0, one pinned model, a final answer, canonical tool names and call ids", () => {
    const store = fileCassetteStore(CASSETTE_DIR);
    const turns: CassetteEntry[] = [];
    for (let turn = 0; ; turn += 1) {
      const recorded = store.read("read-only", CANONICAL_VOCABULARY, "main", String(turn));
      if (!recorded) break;
      turns.push(recorded);
    }
    expect(turns.length).toBeGreaterThan(0);
    // No gap: the recorded files are exactly turns 0..n-1.
    const files = readdirSync(join(CASSETTE_DIR, "read-only", CANONICAL_VOCABULARY, "main")).filter((f) => f.endsWith(".json"));
    expect(files.map((f) => Number(f.slice(0, -".json".length))).sort((a, b) => a - b)).toEqual(turns.map((_, i) => i));
    // One pinned model answered every turn (record mode refuses any other, cassette.ts), and it is named.
    const models = new Set(turns.map((t) => t.response.model));
    expect(models.size).toBe(1);
    expect([...models][0]).toEqual(expect.any(String));
    expect(turns.at(-1)!.response.toolCalls).toEqual([]);
    // The shared registry defines canonical names even when no surface renames a tool.
    const renamed = Object.keys(surfaceProfile.surfaces).flatMap((surface) => renamedTools(surface, surfaceProfile));
    const canonical = buildCoreToolRegistry();
    const own = new Set(renamed.map(([, name]) => name));
    for (const [i, t] of turns.entries()) {
      for (const call of t.response.toolCalls) {
        expect(canonical.has(call.name) && !own.has(call.name), `turn ${i} calls ${call.name}`).toBe(true);
        expect(call.id, `turn ${i} ${call.name} id`).toMatch(/\S/);
      }
    }
  });
});

describe("memoryCassetteStore", () => {
  it("keeps entries by (prompt, turn)", () => {
    const store = memoryCassetteStore([entry("a", "0"), entry("a", "1"), entry("b", "0")]);
    store.write(entry("a", "0"));
    expect(store.entries().map((e) => `${e.promptId}/${e.turn}`)).toEqual(["a/0", "a/1", "b/0"]);
  });
});
