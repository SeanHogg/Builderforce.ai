import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CONFORMANCE_SCRIPT } from "@builderforce/agent-run";
import { CASSETTE_DIR } from "./benchSuiteRunner.js";
import { fileCassetteStore, memoryCassetteStore, type CassetteEntry } from "./cassetteStore.js";

const entry = (promptId: string, turn: string, lane = "main"): CassetteEntry => ({
  promptId, lane, turn, requestHashes: { cloud: "h" }, response: { text: "t", toolCalls: [], finishReason: "stop" },
});

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe("fileCassetteStore", () => {
  it("writes cassettes/<prompt>/<lane>/<turn>.json and reads them back", () => {
    const root = mkdtempSync(join(tmpdir(), "bench-cassette-"));
    dirs.push(root);
    const store = fileCassetteStore(root);
    store.write(entry("read-only", "0"));
    expect(store.read("read-only", "main", "0")).toEqual(entry("read-only", "0"));
    expect(existsSync(join(root, "read-only", "main", "0.json"))).toBe(true);
    expect(store.read("read-only", "main", "1")).toBeUndefined();
  });

  it("regression: a child lane (with its colon) is its own directory and its own ordinals", () => {
    const root = mkdtempSync(join(tmpdir(), "bench-cassette-"));
    dirs.push(root);
    const store = fileCassetteStore(root);
    store.write(entry("spawn-child", "0", "child:0"));
    expect(existsSync(join(root, "spawn-child", "child_0", "0.json"))).toBe(true);
    expect(store.read("spawn-child", "child:0", "0")).toEqual(entry("spawn-child", "0", "child:0"));
    expect(store.read("spawn-child", "main", "0")).toBeUndefined();
  });

  it("clears one prompt's cassette only", () => {
    const root = mkdtempSync(join(tmpdir(), "bench-cassette-"));
    dirs.push(root);
    const store = fileCassetteStore(root);
    store.write(entry("a", "0"));
    store.write(entry("b", "0"));
    store.clear("a");
    expect(store.read("a", "main", "0")).toBeUndefined();
    expect(store.read("b", "main", "0")).toBeDefined();
  });
});

describe("the committed read-only cassette", () => {
  it("is the conformance task's script, turn for turn", () => {
    const store = fileCassetteStore(CASSETTE_DIR);
    CONFORMANCE_SCRIPT.forEach((expected, turn) => {
      const replayed = store.read("read-only", "main", String(turn))!.response;
      expect({ content: replayed.text, toolCalls: replayed.toolCalls.length ? replayed.toolCalls : undefined, model: replayed.model }).toEqual({ content: expected.content, toolCalls: expected.toolCalls, model: expected.model });
    });
  });
});

describe("memoryCassetteStore", () => {
  it("keeps entries by (prompt, turn) and clears by prompt", () => {
    const store = memoryCassetteStore([entry("a", "0"), entry("a", "1"), entry("b", "0")]);
    store.clear("a");
    expect(store.entries().map((e) => e.promptId)).toEqual(["b"]);
  });
});
