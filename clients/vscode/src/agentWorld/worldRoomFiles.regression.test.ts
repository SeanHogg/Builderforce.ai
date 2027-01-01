import { beforeEach, expect, it, vi } from "vitest";

/** Which workspace file the World's room is in: `hq.room.json` for a plain room, `hq.room.v3.json` for one with levels. */
const files = vi.hoisted(() => new Map<string, Uint8Array>());
const failDelete = vi.hoisted(() => ({ value: false }));
const warn = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("vscode", () => {
  class FileSystemError extends Error {
    constructor(message: string, readonly code: string) { super(message); }
  }
  const bytesOf = (path: string): Uint8Array => {
    const bytes = files.get(path);
    if (!bytes) throw new FileSystemError(`${path} not found`, "FileNotFound");
    return bytes;
  };
  return {
    l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
    Uri: { joinPath: (base: { path: string }, ...parts: string[]) => ({ path: [base.path, ...parts].join("/") }) },
    FileSystemError,
    workspace: {
      workspaceFolders: [{ uri: { path: "/ws" } }],
      fs: {
        readFile: async ({ path }: { path: string }) => bytesOf(path),
        stat: async ({ path }: { path: string }) => ({ size: bytesOf(path).length }),
        writeFile: async ({ path }: { path: string }, bytes: Uint8Array) => { files.set(path, bytes); },
        rename: async (from: { path: string }, to: { path: string }) => { files.set(to.path, bytesOf(from.path)); files.delete(from.path); },
        delete: async ({ path }: { path: string }) => {
          if (failDelete.value) throw new FileSystemError("locked", "NoPermissions");
          files.delete(path);
        },
        createDirectory: async () => undefined,
      },
    },
    window: { showWarningMessage: warn },
  };
});
vi.mock("../gateway/gateway", () => ({ getApiKey: async () => undefined, getWebBaseUrl: () => "https://web.example" }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn() }));

import { canvasRoomDesignFrom } from "@builderforce/creation-canvas-contract";
import { handleWorldRoomMessage } from "./worldRoomHost";

const OLD = "/ws/.builderforce/hq.room.json";
const NEW = "/ws/.builderforce/hq.room.v3.json";
const plain = canvasRoomDesignFrom({ schemaVersion: 1, layout: "boardroom", floor: { width: 10, depth: 8 }, wall: { height: 3 }, furniture: [] });
const building = canvasRoomDesignFrom({ ...plain, schemaVersion: 3, layers: [{ id: "network", name: "Network" }] });

const put = (path: string, design: unknown) => files.set(path, new TextEncoder().encode(JSON.stringify(design)));
const stored = (path: string): unknown => { const bytes = files.get(path); return bytes && JSON.parse(new TextDecoder().decode(bytes)); };
const write = (design: unknown) => handleWorldRoomMessage({} as never, { type: "agentWorld.room.write", design }, vi.fn());
async function read(): Promise<unknown> {
  const respond = vi.fn();
  await handleWorldRoomMessage({} as never, { type: "agentWorld.room.read", id: "r" }, respond);
  return respond.mock.calls[0]![2];
}

beforeEach(() => { files.clear(); failDelete.value = false; warn.mockClear(); });

it("regression: a room with layers goes to a file old extensions do not read, and their file keeps the last plain room", async () => {
  expect(building.schemaVersion).toBe(3);
  await write(plain);
  await write(building);
  expect(stored(OLD)).toEqual(plain);
  expect(stored(NEW)).toEqual(building);
  expect(await read()).toEqual({ design: building });
});

it("regression: an old extension saving its own file does not change the room with layers", async () => {
  put(NEW, building);
  put(OLD, { ...plain, floor: { width: 20, depth: 8 } });
  expect(await read()).toEqual({ design: building });
});

it("regression: a room taken back below version 3 is the room again, in the old file", async () => {
  await write(building);
  await write(plain);
  expect(files.has(NEW)).toBe(false);
  expect(stored(OLD)).toEqual(plain);
  expect(await read()).toEqual({ design: plain });
});

it("regression: two saves at once leave the later room in force", async () => {
  await Promise.all([write(building), write(plain)]);
  expect(await read()).toEqual({ design: plain });
});

it("regression: when the version 3 file cannot be removed, the room stays the one it was and the person is told", async () => {
  await write(building);
  failDelete.value = true;
  await write(plain);
  expect(await read()).toEqual({ design: building });
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("could not be saved"));
});

it("regression: a newer room in the version 3 file is not written over", async () => {
  put(NEW, { ...building, schemaVersion: 99 });
  await write(plain);
  expect(stored(NEW)).toMatchObject({ schemaVersion: 99 });
  expect(files.has(OLD)).toBe(false);
});
