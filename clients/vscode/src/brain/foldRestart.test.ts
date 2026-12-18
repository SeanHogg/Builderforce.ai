/**
 * MEM-12 - incremental transcript summarization, proven on the extension host's REAL durable chat store across a
 * host restart (a fresh store, persistence and run store over the same temp directory; nothing in memory survives).
 *
 * The host persists a fold as ONE row - the summary and its cursor (`keepFromId`) together - through
 * `persistFoldMarker` (`packages/brain-embedded/src/runStore/runFoldMarker.ts`) into the durable store
 * (`localFirstStore.ts` -> `createLocalBrainPersistence`), and a restart reconciles by reading the history back
 * scoped to the last marker (`transcriptSeedOf` -> `scopeToConsolidation`). Source rows are never rewritten or pruned.
 *
 * Clause 1: a bounded transcript summarizes old turns and keeps the recent rows, tool-call/result pairs and the active
 * objective. Clause 2: across successive folds and restarts there is ONE summary per covered segment; a crash at any
 * point of the summary's write, or a failed summary, keeps the original transcript and resumes with no row lost or
 * duplicated, and a later fold never re-summarizes a segment a durable summary already covers.
 */

import nodeFs from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { contentText, type BrainMessage } from "@seanhogg/builderforce-brain-embedded";
import { consolidationMarkerOf } from "@seanhogg/builderforce-memory/working";
import {
  boot,
  readBack,
  removeStorageDirectories,
  restart,
  runTurn,
  scriptedModel,
  seedRows,
  storageDirectory,
  tagOf,
  unpairedTools,
  type Machine,
  type ScriptedModel,
} from "./foldRestartTestKit";

afterEach(removeStorageDirectories);

const OBJECTIVE_1 = "[OBJ-1] Rename the parser module and keep its tests green.";
const OBJECTIVE_2 = "[OBJ-2] Now move the parser fixtures next to the module.";
/** More rows than the history window (80) holds, so the first turn of the run must fold. */
const SEEDED = 90;
/** Rows added before the second run, so the history scoped to the first fold outgrows the window again. */
const MORE = 44;

type ReadBack = Awaited<ReturnType<typeof readBack>>;

/** No row lost or duplicated, ONE summary in the seed (the latest), and the seed is exactly what that summary does not cover. */
function expectReconciled(back: ReadBack, acked: readonly BrainMessage[]): void {
  const ids = back.rows.map((row) => row.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const row of acked) expect(ids).toContain(row.id);
  if (!back.latest) {
    expect(back.seed.ids).toEqual(back.unfolded.ids);
    return;
  }
  const markerIds = new Set(back.markers.map((marker) => marker.id));
  expect(back.seed.ids[0]).toBe(back.latest.id);
  expect(back.seed.ids.filter((id) => markerIds.has(id))).toEqual([back.latest.id]);
  expect(back.keepFromId).toBeDefined();
  expect(back.seed.ids.slice(1)).toEqual(back.unfolded.ids.filter((id) => id >= back.keepFromId!));
  // Lineage: each later summary covers further than the one it folds in - never a second summary of the same segment.
  const keeps = back.markers.map((marker) => consolidationMarkerOf({ metadata: marker.metadata ?? null })!.keepFromId!);
  keeps.slice(1).forEach((keep, i) => expect(keep).toBeGreaterThan(keeps[i]!));
}

/** Every seeded row the summary covers (id before its cursor) was handed to the summarizer. */
function expectCoveredSummarized(model: ScriptedModel, tags: ReadonlyMap<string, number>, keepFromId: number): void {
  const input = model.summaryInputs.join("\n");
  const covered = [...tags].filter(([, id]) => id < keepFromId);
  expect(covered.length).toBeGreaterThan(0);
  for (const [tag] of covered) expect(input).toContain(tag);
}

const shows = (messages: ScriptedModel["turns"][number], text: string): boolean => messages.some((m) => contentText(m.content ?? "").includes(text));

async function chatWithHistory(machine: Machine): Promise<{ chatId: number; tags: Map<string, number> }> {
  const chat = await machine.persistence.createChat({ title: "fold restart" });
  return { chatId: chat.id, tags: await seedRows(machine, chat.id, SEEDED) };
}

describe("MEM-12: a durable fold across a host restart", { timeout: 60_000 }, () => {
  it("bounds the transcript: old turns summarized, recent rows, tool pairs and the active objective kept, and the fold survives a restart", async () => {
    const machine = boot(await storageDirectory());
    const { chatId, tags } = await chatWithHistory(machine);
    const model = scriptedModel("a");

    await runTurn(machine, chatId, OBJECTIVE_1, model);

    expect(model.summaryInputs.length).toBeGreaterThan(0);
    expect(model.turns.length).toBeGreaterThan(0);
    expect(model.turns.some((shown) => shown.some((m) => m.role === "tool"))).toBe(true);
    for (const shown of model.turns) {
      expect(shown.length).toBeLessThan(SEEDED);
      expect(shows(shown, "SUMMARY-a-")).toBe(true);
      expect(shown.some((m) => m.role === "user" && contentText(m.content ?? "").includes("[OBJ-1]"))).toBe(true);
      expect(shows(shown, tagOf(SEEDED - 1))).toBe(true);
      expect(shows(shown, tagOf(0))).toBe(false);
      expect(unpairedTools(shown)).toEqual([]);
    }

    const back = await readBack(restart(machine), chatId);
    expect(back.markers).toHaveLength(1);
    expectReconciled(back, machine.acked);
    expectCoveredSummarized(model, tags, back.keepFromId!);
    expect(back.seed.messages.some((m) => m.role === "user" && contentText(m.content ?? "") === OBJECTIVE_1)).toBe(true);
  });

  it("keeps ONE summary per covered segment over successive folds and restarts, and never re-summarizes a covered segment", async () => {
    const first = boot(await storageDirectory());
    const { chatId, tags } = await chatWithHistory(first);
    await runTurn(first, chatId, OBJECTIVE_1, scriptedModel("a"));

    const second = restart(first);
    const afterFirst = await readBack(second, chatId);
    expect(afterFirst.markers).toHaveLength(1);
    await seedRows(second, chatId, MORE, SEEDED);
    const model = scriptedModel("b");
    await runTurn(second, chatId, OBJECTIVE_2, model);

    // The second fold folds the first summary in (lineage) and is never handed a row that summary already covers.
    const input = model.summaryInputs.join("\n");
    expect(input).toContain("SUMMARY-a-1");
    for (const [tag, id] of tags) if (id < afterFirst.keepFromId!) expect(input).not.toContain(tag);

    const third = restart(second);
    const afterSecond = await readBack(third, chatId);
    expect(afterSecond.markers).toHaveLength(2);
    expect(contentText(afterSecond.latest?.content ?? "")).toContain("SUMMARY-b-");
    expect(afterSecond.keepFromId!).toBeGreaterThan(afterFirst.keepFromId!);
    expectReconciled(afterSecond, [...first.acked, ...second.acked]);
    expect(afterSecond.seed.messages.some((m) => contentText(m.content ?? "").includes("SUMMARY-a-"))).toBe(false);

    // Reopening again changes nothing: the reconciliation is a pure read of what is durable.
    expect((await readBack(restart(third), chatId)).seed.ids).toEqual(afterSecond.seed.ids);
  });

  it("a crash BEFORE the summary row is durable keeps the original transcript, and the next run folds it exactly once", async () => {
    const machine = boot(await storageDirectory(), "before-summary-durable");
    const { chatId, tags } = await chatWithHistory(machine);
    await runTurn(machine, chatId, OBJECTIVE_1, scriptedModel("a"));
    expect(machine.crashed).toBe(true);

    const reopened = restart(machine);
    const back = await readBack(reopened, chatId);
    expect(back.markers).toEqual([]);
    expectReconciled(back, machine.acked);
    for (const [tag] of tags) expect(back.seed.messages.some((m) => contentText(m.content ?? "").includes(tag))).toBe(true);

    // Nothing durable covered the old rows, so the next fold summarizes them - once.
    const model = scriptedModel("b");
    await runTurn(reopened, chatId, OBJECTIVE_2, model);
    const after = await readBack(restart(reopened), chatId);
    expect(after.markers).toHaveLength(1);
    expectReconciled(after, [...machine.acked, ...reopened.acked]);
    expectCoveredSummarized(model, tags, after.keepFromId!);
  });

  it("a crash AFTER the summary row is durable resumes from it: covered rows kept on disk, not re-seeded, not re-summarized", async () => {
    const machine = boot(await storageDirectory(), "after-summary-durable");
    const { chatId, tags } = await chatWithHistory(machine);
    const model = scriptedModel("a");
    await runTurn(machine, chatId, OBJECTIVE_1, model);
    expect(machine.crashed).toBe(true);

    const reopened = restart(machine);
    const back = await readBack(reopened, chatId);
    expect(back.markers).toHaveLength(1);
    expectReconciled(back, machine.acked);
    expectCoveredSummarized(model, tags, back.keepFromId!);
    // The source rows are never pruned: every seeded row is still stored, and only the uncovered ones are re-seeded.
    const stored = new Set(back.rows.map((row) => row.id));
    for (const [, id] of tags) expect(stored.has(id)).toBe(true);
    for (const [, id] of tags) expect(back.seed.ids.includes(id)).toBe(id >= back.keepFromId!);

    await seedRows(reopened, chatId, MORE, SEEDED);
    const next = scriptedModel("b");
    await runTurn(reopened, chatId, OBJECTIVE_2, next);
    const input = next.summaryInputs.join("\n");
    expect(input).toContain("SUMMARY-a-1");
    for (const [tag, id] of tags) if (id < back.keepFromId!) expect(input).not.toContain(tag);
    const after = await readBack(restart(reopened), chatId);
    expect(after.markers).toHaveLength(2);
    expectReconciled(after, [...machine.acked, ...reopened.acked]);
  });

  it("a torn journal frame mid-way through the summary write is dropped on reopen: original transcript intact, no corrupt copy", async () => {
    const machine = boot(await storageDirectory(), "torn-summary-frame", false);
    const { chatId, tags } = await chatWithHistory(machine);
    await runTurn(machine, chatId, OBJECTIVE_1, scriptedModel("a"));
    expect(machine.crashed).toBe(true);
    expect(machine.torn!.after).toBeGreaterThan(machine.torn!.before);

    const reopened = restart(machine);
    const back = await readBack(reopened, chatId);
    expect(back.markers).toEqual([]);
    expectReconciled(back, machine.acked);
    expect(nodeFs.readdirSync(machine.root).filter((name) => name.includes(".corrupt-"))).toEqual([]);

    // The reopened store takes the next fold normally.
    const model = scriptedModel("b");
    await runTurn(reopened, chatId, OBJECTIVE_2, model);
    const after = await readBack(restart(reopened), chatId);
    expect(after.markers).toHaveLength(1);
    expectReconciled(after, [...machine.acked, ...reopened.acked]);
    expectCoveredSummarized(model, tags, after.keepFromId!);
  });

  it("a failed summary writes no summary row, keeps the recent history and objective, and the next run resumes without losing or duplicating a row", async () => {
    const machine = boot(await storageDirectory());
    const { chatId, tags } = await chatWithHistory(machine);
    const failing = scriptedModel("a", "fail");
    await runTurn(machine, chatId, OBJECTIVE_1, failing);

    expect(failing.summaryInputs.length).toBeGreaterThan(0);
    for (const shown of failing.turns) {
      expect(shows(shown, "SUMMARY-")).toBe(false);
      expect(shows(shown, "[OBJ-1]")).toBe(true);
      expect(shows(shown, tagOf(SEEDED - 1))).toBe(true);
      expect(unpairedTools(shown)).toEqual([]);
    }

    const reopened = restart(machine);
    const back = await readBack(reopened, chatId);
    expect(back.markers).toEqual([]);
    expectReconciled(back, machine.acked);

    const model = scriptedModel("b");
    await runTurn(reopened, chatId, OBJECTIVE_2, model);
    const after = await readBack(restart(reopened), chatId);
    expect(after.markers).toHaveLength(1);
    expectReconciled(after, [...machine.acked, ...reopened.acked]);
    expectCoveredSummarized(model, tags, after.keepFromId!);
  });
});
