import { beforeEach, expect, it, vi } from "vitest";

/** The office an earlier version kept in the folder: read for the person to choose from, settled for the folder, and never written. */

vi.mock("vscode", async () => (await import("./roomWorkspace.test-util")).vscodeModule);
const logLine = vi.hoisted(() => vi.fn());
vi.mock("../diagnostics/errorReporter", () => ({ logLine }));

import { canvasRoomDesignFrom } from "@builderforce/creation-canvas-contract";
import type { AgentWorldFolderOffice } from "../panels/agentWorldFrames";
import { disk, resetWorkspace, vscodeModule } from "./roomWorkspace.test-util";
import { handleWorldRoomMessage } from "./worldRoomHost";

const PLAIN = "/ws/.builderforce/hq.room.json";
const BUILDING = "/ws/.builderforce/hq.room.v3.json";
const BEFORE = "/ws/.builderforce/hq.room.before.json";
const UNSAVED = "/ws/.builderforce/cache/hq.room.unsaved.json";
const plain = canvasRoomDesignFrom({ schemaVersion: 1, layout: "boardroom", floor: { width: 10, depth: 8 }, wall: { height: 3 }, furniture: [] });
const building = canvasRoomDesignFrom({ ...plain, schemaVersion: 3, layers: [{ id: "network", name: "Network" }] });
const wider = { ...plain, floor: { width: 14, depth: 8 } };

const put = (path: string, value: unknown) => { disk.files.set(path, new TextEncoder().encode(typeof value === "string" ? value : JSON.stringify(value))); };
/** The editor's own memory, which outlives a window. */
function memory() {
  const kept = new Map<string, unknown>();
  return { get: (key: string, none: unknown) => kept.get(key) ?? none, update: async (key: string, value: unknown) => { kept.set(key, value); } } as never;
}
async function ask(state: never, type: "folder" | "folderSettled"): Promise<unknown> {
  const respond = vi.fn();
  expect(await handleWorldRoomMessage(state, { type: `agentWorld.room.${type}`, id: "r" }, respond)).toBe(true);
  const [, ok, data] = respond.mock.calls[0]!;
  expect(ok).toBe(true);
  return data;
}
const found = async (state = memory()) => (await ask(state, "folder") as { office: AgentWorldFolderOffice | null }).office;

beforeEach(() => { resetWorkspace(); logLine.mockClear(); });

it("regression: a folder that never had an office has nothing to offer", async () => {
  expect(await found()).toBeNull();
});

it("regression: the office is the building's file where there is one, else the plain one, as the contract reads it", async () => {
  put(PLAIN, { ...plain, floor: { width: 500, depth: 8 }, stray: "<script>" });
  expect(await found()).toEqual({ choices: [{ kind: "office", design: canvasRoomDesignFrom({ ...plain, floor: { width: 500, depth: 8 } }) }], unread: [], settled: false });
  put(BUILDING, building);
  expect((await found())!.choices).toEqual([{ kind: "office", design: building }]);
});

it("regression: it is offered with and without the edits that were never saved into it, and the older one beside it", async () => {
  put(PLAIN, plain);
  put(UNSAVED, { on: plain, made: wider });
  put(BEFORE, building);
  const { choices } = (await found())!;
  expect(choices.map(({ kind }) => kind)).toEqual(["office", "withEdits", "before"]);
  expect(choices).toMatchObject([{ design: plain }, { design: { floor: { width: 14, depth: 8 }, wall: { height: 3 } } }, { design: building }]);
});

it("regression: edits without the office they were made on are offered as what they made", async () => {
  put(UNSAVED, { on: plain, made: wider });
  expect((await found())!.choices).toEqual([{ kind: "withEdits", design: canvasRoomDesignFrom(wider) }]);
});

it("regression: every file that cannot be read is named with its reason, and holds up none of the others", async () => {
  put(PLAIN, "{ broken");
  put(UNSAVED.replace(/json$/, "2.json"), { on: plain, made: { ...plain, schemaVersion: 99 } });
  put(BEFORE, plain);
  const office = (await found())!;
  expect(office.choices).toEqual([{ kind: "before", design: plain }]);
  expect(office.unread).toEqual([
    { file: ".builderforce/hq.room.json", reason: "hq.room.json is not a room design." },
    { file: ".builderforce/cache/hq.room.unsaved.2.json", reason: "A newer version saved it. Update to use it." },
  ]);
  expect(logLine).toHaveBeenCalledWith(expect.stringContaining("hq.room.unsaved.2.json"));
});

it("regression: an office a newer version saved keeps its number, and nothing is put together with it", async () => {
  put(PLAIN, { ...plain, schemaVersion: 99 });
  put(UNSAVED, { on: plain, made: wider });
  expect((await found())!.choices).toMatchObject([{ kind: "office", design: { schemaVersion: 99 } }]);
  expect((await found())!.choices).toHaveLength(1);
});

it("regression: a folder is settled for every session, and another folder is not", async () => {
  const state = memory(), here = vscodeModule.workspace.workspaceFolders[0]!;
  put(PLAIN, plain);
  put(PLAIN.replace("/ws", "/other"), plain);
  await ask(state, "folderSettled");
  // It can still be added from where the person looks for it.
  expect(await found(state)).toMatchObject({ settled: true, choices: [{ kind: "office" }] });
  try {
    vscodeModule.workspace.workspaceFolders[0] = { uri: { path: "/other" } };
    expect(await found(state)).toMatchObject({ settled: false });
    await ask(state, "folderSettled");
  } finally {
    vscodeModule.workspace.workspaceFolders[0] = here;
  }
  expect(await found(state)).toMatchObject({ settled: true });
});

it("regression: two windows that settle different folders at the same moment both stay settled", async () => {
  const written: string[] = [];
  const state = { get: (_key: string, none: unknown) => none, update: async (key: string) => { written.push(key); } } as never;
  await ask(state, "folderSettled");
  const here = vscodeModule.workspace.workspaceFolders[0]!;
  try {
    vscodeModule.workspace.workspaceFolders[0] = { uri: { path: "/other" } };
    await ask(state, "folderSettled");
  } finally {
    vscodeModule.workspace.workspaceFolders[0] = here;
  }
  expect(new Set(written).size).toBe(2);
});

it("regression: none of the person's files is ever changed or removed", async () => {
  const state = memory();
  put(PLAIN, plain);
  put(BUILDING, building);
  put(BEFORE, plain);
  put(UNSAVED, { on: building, made: { ...building, floor: { width: 14, depth: 8 } } });
  const before = new Map(disk.files);
  await found(state);
  await ask(state, "folderSettled");
  await found(state);
  expect(disk.files).toEqual(before);
});
