import { beforeEach, expect, it, vi } from "vitest";

/** What a save may write over: only the room this World read. The other window, or a git pull, is the test writing to the disk itself. */

vi.mock("vscode", async () => (await import("./roomWorkspace.test-util")).vscodeModule);
vi.mock("../gateway/gateway", () => ({ getApiKey: async () => undefined, getWebBaseUrl: () => "https://web.example" }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn() }));

import { ROOM_DESIGN_FILE_MAX_BYTES, canvasRoomDesignFrom, type CanvasRoomDesign } from "@builderforce/creation-canvas-contract";
import { disk, resetWorkspace, told, vscodeModule } from "./roomWorkspace.test-util";
import { handleWorldRoomMessage } from "./worldRoomHost";

const V2 = "/ws/.builderforce/hq.room.json";
const V3 = "/ws/.builderforce/hq.room.v3.json";
const BEFORE = "/ws/.builderforce/hq.room.before.json";
const plain = canvasRoomDesignFrom({ schemaVersion: 1, layout: "boardroom", floor: { width: 10, depth: 8 }, wall: { height: 3 }, furniture: [] });
const building = canvasRoomDesignFrom({ ...plain, schemaVersion: 3, layers: [{ id: "network", name: "Network" }] });
const wider = (design: CanvasRoomDesign, width: number): CanvasRoomDesign => canvasRoomDesignFrom({ ...design, floor: { ...design.floor, width } });

const put = (path: string, text: string) => disk.files.set(path, new TextEncoder().encode(text));
const onDisk = (path: string): string | undefined => { const bytes = disk.files.get(path); return bytes && new TextDecoder().decode(bytes); };
const designOn = (path: string): unknown => JSON.parse(onDisk(path) ?? "null");

/** One message to the host, and what it answers. */
async function ask(type: "read" | "write", payload: Record<string, unknown> = {}): Promise<{ ok: boolean; result: unknown; error: unknown }> {
  const respond = vi.fn();
  await handleWorldRoomMessage({} as never, { type: `agentWorld.room.${type}`, id: "m", ...payload }, respond);
  const [, ok, result, error] = respond.mock.calls[0]!;
  return { ok, result, error };
}
const save = async (design: CanvasRoomDesign) => (await ask("write", { design })).result;
const KEPT = { reload: true };
const SAVED = { reload: false };

beforeEach(resetWorkspace);

it("regression: a version 3 room that came in after this World read the plain one is neither hidden nor deleted by a save, and is the room from then on", async () => {
  put(V2, JSON.stringify(plain));
  await ask("read");
  put(V3, JSON.stringify(building));
  expect(await save(wider(plain, 14))).toEqual(KEPT);
  expect(designOn(V3)).toEqual(building);
  expect(designOn(V2)).toEqual(plain);
  expect(told.warning).toHaveBeenCalledWith(expect.stringContaining("The stored room was changed somewhere else"));

  // Read again, as the World does then, it is this World's to change: also back to a plain room.
  expect((await ask("read")).result).toEqual({ design: building });
  expect(await save(wider(plain, 14))).toEqual(SAVED);
  expect(disk.files.has(V3)).toBe(false);
  expect(designOn(V2)).toEqual(wider(plain, 14));
});

it.each([["version 3", V3, building], ["plain", V2, plain]] as const)("regression: of two windows on the same %s room, the second to save does not write over the first", async (_kind, path, room) => {
  put(path, JSON.stringify(room));
  await ask("read");
  put(path, JSON.stringify(wider(room, 12)));
  expect(await save(wider(room, 14))).toEqual(KEPT);
  expect(designOn(path)).toEqual(wider(room, 12));
});

it("regression: a room that appeared after this World found none is not written over", async () => {
  expect((await ask("read")).result).toEqual({ design: null });
  put(V2, JSON.stringify(plain));
  expect(await save(wider(plain, 14))).toEqual(KEPT);
  expect(designOn(V2)).toEqual(plain);
});

it("regression: a room another window saves while this one is writing is not replaced", async () => {
  put(V2, JSON.stringify(plain));
  await ask("read");
  const real = vscodeModule.workspace.fs.writeFile;
  const writing = vi.spyOn(vscodeModule.workspace.fs, "writeFile").mockImplementation(async (uri, bytes) => {
    await real(uri, bytes);
    put(V2, JSON.stringify(wider(plain, 12)));
  });
  try {
    expect(await save(wider(plain, 14))).toEqual(KEPT);
  } finally {
    writing.mockRestore();
  }
  expect(designOn(V2)).toEqual(wider(plain, 12));
  expect([...disk.files.keys()]).toEqual([V2]);
});

it.each([
  ["the room is written", "a room to keep", 1],
  ["the replaced room is written", "a room to keep", 2],
  ["the room is written", "word to forget the kept one", 1],
] as const)("regression: a save refused because another window saved while %s (with %s) leaves the other window's kept room as it was", async (_when, sent, nth) => {
  put(V2, JSON.stringify(plain));
  await ask("read");
  const real = vscodeModule.workspace.fs.writeFile;
  let writes = 0;
  const writing = vi.spyOn(vscodeModule.workspace.fs, "writeFile").mockImplementation(async (uri, bytes) => {
    await real(uri, bytes);
    if (++writes !== nth) return;
    put(V2, JSON.stringify(wider(plain, 12)));
    put(BEFORE, JSON.stringify(wider(plain, 11)));
  });
  try {
    expect((await ask("write", { design: wider(plain, 14), before: sent === "a room to keep" ? plain : null })).result).toEqual(KEPT);
  } finally {
    writing.mockRestore();
  }
  expect([designOn(V2), designOn(BEFORE)]).toEqual([wider(plain, 12), wider(plain, 11)]);
  expect([...disk.files.keys()].sort()).toEqual([BEFORE, V2].sort());
});

it("regression: going back below version 3 does not write over a plain room that an older extension changed since; read again, it may", async () => {
  put(V2, JSON.stringify(plain));
  put(V3, JSON.stringify(building));
  await ask("read");
  put(V2, JSON.stringify(wider(plain, 12)));
  expect(await save(wider(plain, 14))).toEqual(KEPT);
  expect([designOn(V2), designOn(V3)]).toEqual([wider(plain, 12), building]);

  expect((await ask("read")).result).toEqual({ design: building });
  expect(await save(wider(plain, 14))).toEqual(SAVED);
  expect([designOn(V2), disk.files.has(V3)]).toEqual([wider(plain, 14), false]);
});

it("regression: going back below version 3 does not write over a plain file nobody can read, which never holds up the version 3 room", async () => {
  put(V2, "<<<<<<< HEAD");
  put(V3, JSON.stringify(building));
  expect((await ask("read")).result).toEqual({ design: building });
  expect(await save(wider(building, 12))).toEqual(SAVED);
  expect(await save(plain)).toEqual(KEPT);
  expect(told.warning).toHaveBeenCalledWith(expect.stringContaining("hq.room.json is not a room design"));
  expect([onDisk(V2), designOn(V3)]).toEqual(["<<<<<<< HEAD", wider(building, 12)]);
});

it("this World's own saves follow one another, whichever file each goes to", async () => {
  await ask("read");
  for (const design of [plain, wider(plain, 12), building, wider(building, 12), plain]) expect(await save(design)).toEqual(SAVED);
  expect([disk.files.has(V3), designOn(V2)]).toEqual([false, plain]);
  expect(told.warning).not.toHaveBeenCalled();
});

const whole = JSON.stringify(building);
it.each([
  ["with a merge's conflict markers", `<<<<<<< HEAD\n${whole}\n=======\n${whole}\n>>>>>>> theirs\n`],
  ["cut short", whole.slice(0, 40)],
  ["empty", ""],
  ["too large", " ".repeat(ROOM_DESIGN_FILE_MAX_BYTES + 1)],
])("regression: a version 3 room %s is never replaced or deleted, and the person is told in words", async (_how, text) => {
  put(V2, JSON.stringify(plain));
  put(V3, text);
  const { ok, error } = await ask("read");
  expect(ok).toBe(false);
  expect(error).toMatch(/^\.builderforce\/hq\.room\.v3\.json could not be read: hq\.room\.v3\.json is .+ a room design\. Nothing is saved over this file\./);
  expect(told.warning).toHaveBeenCalledWith(error);
  expect(await save(wider(plain, 14))).toEqual(KEPT);
  expect(onDisk(V3) === text).toBe(true);
  expect(designOn(V2)).toEqual(plain);
});

it("regression: a room that became unreadable after it was read is not written over either", async () => {
  put(V3, whole);
  await ask("read");
  put(V3, whole.slice(0, 40));
  expect(await save(plain)).toEqual(KEPT);
  expect(onDisk(V3)).toBe(whole.slice(0, 40));
  expect(disk.files.has(V2)).toBe(false);
});

it("regression: a room is written beside its file and then takes its place, so a write that fails leaves the old one whole and nothing behind", async () => {
  put(V2, JSON.stringify(plain));
  await ask("read");
  const written = vi.spyOn(vscodeModule.workspace.fs, "writeFile");
  try {
    disk.refused.add(V2);
    // The disk is at fault, not another window: the World keeps the edit, and its next save goes through.
    expect(await save(wider(plain, 14))).toEqual(SAVED);
    expect(told.warning).toHaveBeenCalledWith(expect.stringContaining("disk full"));
    expect([...disk.files.keys()]).toEqual([V2]);
    expect(designOn(V2)).toEqual(plain);
    disk.refused.clear();
    await save(wider(plain, 16));
    expect(designOn(V2)).toEqual(wider(plain, 16));
    expect(written).toHaveBeenCalledTimes(2);
    expect(written.mock.calls.map(([{ path }]) => path)).not.toContain(V2);
  } finally {
    written.mockRestore();
  }
});
