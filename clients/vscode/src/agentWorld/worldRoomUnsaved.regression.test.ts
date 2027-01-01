import { beforeEach, expect, it, vi } from "vitest";

/** The person's edit that could not be saved: kept with the room it was made on until it is saved, applied or discarded. */

vi.mock("vscode", async () => (await import("./roomWorkspace.test-util")).vscodeModule);
vi.mock("../gateway/gateway", () => ({ getApiKey: async () => undefined, getWebBaseUrl: () => "https://web.example" }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn() }));

import { canvasRoomDesignFrom, defaultCanvasRoomDesign, reapplyRoomEdit, type CanvasRoomDesign } from "@builderforce/creation-canvas-contract";
import type { UnsavedRoomEdit } from "../panels/agentWorldFrames";
import { disk, resetWorkspace, vscodeModule } from "./roomWorkspace.test-util";
import { handleWorldRoomMessage, saveRoomDraft } from "./worldRoomHost";
import { UNSAVED_EDITS_MAX, createUnsavedRoomEdits } from "./worldRoomUnsaved";

const ROOM = "/ws/.builderforce/hq.room.json";
const UNSAVED = "/ws/.builderforce/cache/hq.room.unsaved.json";
const office = canvasRoomDesignFrom({ schemaVersion: 1, layout: "boardroom", floor: { width: 10, depth: 8 }, wall: { height: 3 }, furniture: [] });
const sized = (room: CanvasRoomDesign, floor: Partial<CanvasRoomDesign["floor"]>): CanvasRoomDesign => canvasRoomDesignFrom({ ...room, floor: { ...room.floor, ...floor } });
const higher = (room: CanvasRoomDesign, height: number): CanvasRoomDesign => canvasRoomDesignFrom({ ...room, wall: { ...room.wall, height } });

/** Another window, or a git pull, saves the room. */
const savedElsewhere = (room: CanvasRoomDesign) => disk.files.set(ROOM, new TextEncoder().encode(JSON.stringify(room)));
async function ask(type: "read" | "write", payload: Record<string, unknown> = {}): Promise<unknown> {
  const respond = vi.fn();
  await handleWorldRoomMessage({} as never, { type: `agentWorld.room.${type}`, id: "m", ...payload }, respond);
  return respond.mock.calls[0]![2];
}
const open = async (made?: CanvasRoomDesign) => (await ask("read", { made })) as { design: CanvasRoomDesign; unsaved?: UnsavedRoomEdit<CanvasRoomDesign> };
const save = (design: CanvasRoomDesign) => ask("write", { design, keep: true });
const forget = () => handleWorldRoomMessage({} as never, { type: "agentWorld.room.forget" }, vi.fn());
const KEPT = { reload: true };
const folder = { path: "/ws" } as Parameters<ReturnType<typeof createUnsavedRoomEdits>["offer"]>[0];
const onDisk = (path: string): unknown => JSON.parse(new TextDecoder().decode(disk.files.get(path)));
const keptFiles = () => [...disk.files.keys()].filter((path) => path.includes("/cache/"));
const wide = sized(office, { width: 14 });

beforeEach(async () => {
  // What a test left settling or undecided outlives a read on purpose: it is taken in and discarded first.
  disk.refused.clear();
  await open();
  await forget();
  resetWorkspace();
  savedElsewhere(office);
  await open();
});

it("regression: an edit refused as the World closes is handed back each time that office opens, until the person decides", async () => {
  const theirs = higher(office, 4);
  savedElsewhere(theirs);
  expect(await save(wide)).toEqual(KEPT);
  // The World that sent it is closed: nobody reads the answer.
  for (let opened = 0; opened < 2; opened += 1) expect(await open()).toEqual({ design: theirs, unsaved: { on: office, made: wide } });
  await forget();
  expect(await open()).toEqual({ design: theirs });
  expect([...disk.files.keys()]).toEqual([ROOM]);
});

it("regression: a save that failed before the refused one does not move the room the edit is compared with, so both changes come back", async () => {
  disk.refused.add(ROOM);
  expect(await save(wide)).toEqual({ reload: false });
  disk.refused.clear();
  const theirs = higher(office, 4);
  savedElsewhere(theirs);
  const both = sized(wide, { depth: 9 });
  expect(await save(both)).toEqual(KEPT);
  const { design, unsaved } = await open(both);
  expect(unsaved).toEqual({ on: office, made: both });
  expect(reapplyRoomEdit(unsaved!.on, unsaved!.made, design)).toMatchObject({ floor: { width: 14, depth: 9 }, wall: { height: 4 } });
});

it("regression: an edit whose save failed is handed back when the World closed before another save, and is gone once one went through", async () => {
  disk.refused.add(ROOM);
  await save(wide);
  expect(disk.files.has(UNSAVED)).toBe(true);
  disk.refused.clear();
  await save(wide);
  expect(disk.files.has(UNSAVED)).toBe(false);

  disk.refused.add(ROOM);
  await save(office);
  expect((await open()).unsaved).toEqual({ on: wide, made: office });
  await forget();
});

it("regression: an edit refused while an earlier one is undecided is kept together with it, and a later save leaves both", async () => {
  savedElsewhere(higher(office, 4));
  await save(wide);
  const { design } = await open();
  savedElsewhere(higher(office, 5));
  expect(await save(sized(design, { depth: 9 }))).toEqual(KEPT);
  const again = await open();
  expect(again.unsaved!.made.floor).toMatchObject({ width: 14, depth: 9 });
  await save(higher(again.design, 6));
  const last = await open();
  expect(reapplyRoomEdit(last.unsaved!.on, last.unsaved!.made, last.design)).toMatchObject({ floor: { width: 14, depth: 9 }, wall: { height: 6 } });
  await forget();
});

it("regression: an applied edit stays kept until the save that holds it is through", async () => {
  const theirs = higher(office, 4);
  savedElsewhere(theirs);
  await save(wide);
  const { design, unsaved } = await open();
  const applied = reapplyRoomEdit(unsaved!.on, unsaved!.made, design);
  const apply = () => ask("write", { design: applied, keep: true, applied: true });

  disk.refused.add(ROOM);
  expect(await apply()).toEqual({ reload: false });
  expect(keptFiles().map(onDisk)).toEqual([{ on: theirs, made: applied }]);
  disk.refused.clear();
  const again = higher(office, 5);
  savedElsewhere(again);
  expect(await apply()).toEqual(KEPT);
  expect(await open(applied)).toEqual({ design: again, unsaved: { on: theirs, made: applied } });

  expect(await apply()).toEqual({ reload: false });
  expect(onDisk(ROOM)).toEqual(applied);
  expect(keptFiles()).toEqual([]);
});

it("regression: two windows on one folder each keep their own edit, and neither replaces or removes the other's", async () => {
  const [one, two] = [createUnsavedRoomEdits(), createUnsavedRoomEdits()];
  const [mine, theirs] = [{ on: office, made: wide }, { on: office, made: higher(office, 5) }];
  await one.failed(folder, mine, false);
  await two.failed(folder, theirs, false);
  await one.failed(folder, mine, false);
  expect(keptFiles().map(onDisk)).toEqual([mine, theirs]);
  await one.saved(folder, false);
  expect(keptFiles().map(onDisk)).toEqual([theirs]);

  // A file that holds something else by now is not this window's to remove either.
  await one.failed(folder, mine, false);
  disk.files.set(UNSAVED, new TextEncoder().encode(JSON.stringify(theirs)));
  await one.saved(folder, false);
  expect(keptFiles()).toHaveLength(2);
});

it("regression: the edits that are kept are offered one after the other", async () => {
  const edits = [wide, higher(office, 5)].map((made) => ({ on: office, made }));
  for (const edit of edits) await createUnsavedRoomEdits().failed(folder, edit, false);
  expect((await open()).unsaved).toEqual(edits[0]);
  expect(await ask("write", { design: wide, keep: true, applied: true })).toEqual({ reload: false, unsaved: edits[1] });
  await forget();
  expect(keptFiles()).toEqual([]);
  expect(await open()).toEqual({ design: wide });
});

it("regression: discarding the offered edit does not offer the one that is still on screen, which its next save carries", async () => {
  await createUnsavedRoomEdits().failed(folder, { on: office, made: higher(office, 5) }, false);
  expect((await open()).unsaved).toBeDefined();
  disk.refused.add(ROOM);
  await save(wide);
  const respond = vi.fn();
  await handleWorldRoomMessage({} as never, { type: "agentWorld.room.forget", id: "f" }, respond);
  expect(respond).toHaveBeenCalledWith("f", true, {});
  disk.refused.clear();
  await save(wide);
  expect(keptFiles()).toEqual([]);
});

it("regression: with no file left, a further edit pushes none out and stays in memory until one is free", async () => {
  const edit = (width: number) => ({ on: office, made: sized(office, { width }) });
  for (let n = 0; n < UNSAVED_EDITS_MAX; n += 1) await createUnsavedRoomEdits().failed(folder, edit(11 + n), false);
  const before = keptFiles().map(onDisk);
  const late = createUnsavedRoomEdits();
  await late.failed(folder, edit(19), false);
  expect(keptFiles().map(onDisk)).toEqual(before);
  expect(await late.offer(folder)).toEqual(edit(19));
  disk.files.delete(UNSAVED);
  expect(await late.offer(folder)).toEqual(edit(19));
  expect(onDisk(UNSAVED)).toEqual(edit(19));
});

it("regression: an edit whose own file could not be written either is offered every time the office opens, and stored once that works", async () => {
  disk.refused.add(ROOM).add(UNSAVED);
  await save(wide);
  for (let opened = 0; opened < 2; opened += 1) expect((await open()).unsaved).toEqual({ on: office, made: wide });
  expect(keptFiles()).toEqual([]);
  disk.refused.clear();
  await open();
  expect(onDisk(UNSAVED)).toEqual({ on: office, made: wide });
  await forget();
});

it.each(["on", "made"])("regression: an edit a newer version kept (its %s) is not offered, and its file stays as it is", async (newer) => {
  const edit = { on: office, made: wide };
  const text = JSON.stringify({ ...edit, [newer]: { ...office, schemaVersion: 99, ceiling: "glass" } });
  disk.files.set(UNSAVED, new TextEncoder().encode(text));
  expect(await open()).toEqual({ design: office });
  disk.refused.add(ROOM);
  await save(wide);
  disk.refused.clear();
  await save(wide);
  expect(new TextDecoder().decode(disk.files.get(UNSAVED))).toBe(text);
});

it("regression: an edit still settling when its tab closed is saved from the draft, once, and not after its own save", async () => {
  const draft = (design: CanvasRoomDesign) => handleWorldRoomMessage({} as never, { type: "agentWorld.room.draft", design }, vi.fn());
  await draft(wide);
  expect(onDisk(ROOM)).toEqual(office);
  await saveRoomDraft();
  expect(onDisk(ROOM)).toEqual(wide);

  await draft(sized(wide, { depth: 9 }));
  await save(office);
  await saveRoomDraft();
  expect(onDisk(ROOM)).toEqual(office);

  // Refused, it is kept like any other.
  await draft(wide);
  savedElsewhere(higher(office, 4));
  await saveRoomDraft();
  expect((await open()).unsaved).toEqual({ on: office, made: wide });
  await forget();
});

it.each(["a draft", "a late save"])("regression: %s goes to no other folder that was opened meanwhile, and is offered when its own opens again", async (how) => {
  const folders = vscodeModule.workspace.workspaceFolders;
  const own = [...folders];
  const send = async () => {
    if (how === "a late save") return void expect(await save(wide)).toEqual(KEPT);
    await saveRoomDraft();
  };
  if (how === "a draft") await handleWorldRoomMessage({} as never, { type: "agentWorld.room.draft", design: wide }, vi.fn());
  folders.splice(0, folders.length, { uri: { path: "/other" } });
  try {
    await send();
    // After a refused save the World reads again, with the room that is on its screen: that one must not stay there for the next save.
    expect(await open(how === "a late save" ? wide : undefined)).toEqual({ design: how === "a late save" ? defaultCanvasRoomDesign() : null });
    expect([...disk.files.keys()].filter((path) => path.startsWith("/other"))).toEqual([]);
    expect(onDisk(ROOM)).toEqual(office);
  } finally {
    folders.splice(0, folders.length, ...own);
  }
  expect(await open()).toEqual({ design: office, unsaved: { on: office, made: wide } });
});

it("a kept edit that nobody can read never holds up the room", async () => {
  disk.files.set(UNSAVED, new TextEncoder().encode("{ broken"));
  expect(await open()).toEqual({ design: office });
});
