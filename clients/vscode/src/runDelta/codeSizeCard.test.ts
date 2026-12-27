import { describe, expect, it } from "vitest";
import { createMemoryLocalFirstStore } from "@builderforce/local-first";
import type { ComputedRunDeltaCard } from "@builderforce/agent-tools/run-delta";
import { createCodeSizeAtRun } from "./codeSizeAtRun";
import { codeSizeOfRun, withCodeSize } from "./codeSizeCard";
import type { StoredRunDelta } from "./runDeltaRecords";

const SUMMARY = { files: 2, physicalLines: 0, codeLines: 1_000, testCodeLines: 300, godFiles: 4, largest: [], byTopDir: {} };
const ROOT = "/work/repo";
const metric = (metricId: string, before: number, after: number) => ({ metricId, before, after });
const stored = (metrics: Array<ReturnType<typeof metric>>): StoredRunDelta => ({
  value: { delta: { dimensions: [{ id: "quality", metrics }] } },
  local: { root: ROOT },
} as unknown as StoredRunDelta);
const card = (runId: string): ComputedRunDeltaCard => ({ chatId: 1, runId, repo: ROOT, root: ROOT, delta: { runId } } as unknown as ComputedRunDeltaCard);

function setup() {
  const store = createMemoryLocalFirstStore();
  const atRun = createCodeSizeAtRun({
    store, deviceId: () => "device", repositoryRoot: async (folder) => folder, headOf: async () => "abc", identityOf: async () => "id",
    measure: async () => ({ summary: SUMMARY, commit: "abc", scope: ".", truncated: false, skipped: [] }) as never, log: () => {},
  });
  return { store, atRun };
}

describe("withCodeSize", () => {
  it("a work-mode run's card carries the recorded before and after", async () => {
    const { store, atRun } = setup();
    atRun.begin({ runId: "w", chatMode: "work", folders: [ROOT] });
    await atRun.finish({ runId: "w", chatMode: "work" }, stored([metric("code.lines", 100, 60), metric("code.godFiles", 2, 1)]));
    const [withSize] = await withCodeSize(store, [card("w")]);
    expect(withSize?.codeSize).toEqual({ beforeLines: 1_000, afterLines: 960, beforeGodFiles: 4, afterGodFiles: 3 });
  });

  it("regression: a chat-mode run's card has no codeSize (nothing was measured or recorded)", async () => {
    const { store, atRun } = setup();
    atRun.begin({ runId: "c", chatMode: "chat", folders: [ROOT] });
    await atRun.finish({ runId: "c", chatMode: "chat" }, stored([metric("code.lines", 100, 60), metric("code.godFiles", 2, 1)]));
    const [plain] = await withCodeSize(store, [card("c")]);
    expect(plain).toEqual(card("c"));
    expect(plain).not.toHaveProperty("codeSize");
  });

  it("leaves a card whose run recorded nothing as it was, and attaches per card by run", async () => {
    const { store, atRun } = setup();
    atRun.begin({ runId: "w", folders: [ROOT] });
    await atRun.finish({ runId: "w" }, stored([metric("code.lines", 0, 5), metric("code.godFiles", 0, 0)]));
    const cards = await withCodeSize(store, [card("w"), card("other")]);
    expect(cards[0]).toHaveProperty("codeSize");
    expect(cards[1]).not.toHaveProperty("codeSize");
  });
});

describe("codeSizeOfRun", () => {
  it("maps a recorded run to the card's four numbers", () => {
    const summary = (codeLines: number, godFiles: number) => ({ ...SUMMARY, codeLines, godFiles });
    expect(codeSizeOfRun({ kind: "code-size-run", run: "r", before: summary(10, 1), after: summary(12, 2), delta: {} as never }))
      .toEqual({ beforeLines: 10, afterLines: 12, beforeGodFiles: 1, afterGodFiles: 2 });
  });
});
