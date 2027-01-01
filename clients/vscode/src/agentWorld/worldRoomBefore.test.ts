import { beforeEach, expect, it, vi } from "vitest";

/** The room a file replaced is kept in the workspace, stored before the room that replaces it. */

const files = vi.hoisted(() => new Map<string, string>());
/** Every write, in order; a path in `refused` cannot be written. */
const disk = vi.hoisted(() => ({ writes: [] as string[], refused: new Set<string>() }));
const warn = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => undefined));

vi.mock("vscode", () => {
  class FileSystemError extends Error {
    constructor(message: string, readonly code: string) { super(message); }
  }
  const read = (path: string): Uint8Array => {
    const text = files.get(path);
    if (text === undefined) throw new FileSystemError(`${path} not found`, "FileNotFound");
    return new TextEncoder().encode(text);
  };
  return {
    l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
    Uri: { joinPath: (base: { path: string }, ...parts: string[]) => ({ path: [base.path, ...parts].join("/") }) },
    FileSystemError,
    workspace: {
      workspaceFolders: [{ uri: { path: "/ws" } }],
      fs: {
        stat: async ({ path }: { path: string }) => ({ size: read(path).length }),
        readFile: async ({ path }: { path: string }) => read(path),
        writeFile: async ({ path }: { path: string }, bytes: Uint8Array) => { files.set(path, new TextDecoder().decode(bytes)); },
        // A file is written under a name of its own, then takes its place.
        rename: async (from: { path: string }, { path }: { path: string }) => {
          if (disk.refused.has(path)) throw new Error("disk full");
          disk.writes.push(path);
          files.set(path, files.get(from.path)!);
          files.delete(from.path);
        },
        delete: async ({ path }: { path: string }) => { read(path); files.delete(path); },
        createDirectory: async () => undefined,
      },
    },
    window: { showWarningMessage: warn },
  };
});
vi.mock("../gateway/gateway", () => ({ getApiKey: async () => undefined, getWebBaseUrl: () => "https://web.example" }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn() }));

import { roomLayoutDesign } from "@builderforce/creation-canvas-contract";
import { handleWorldRoomMessage } from "./worldRoomHost";

const ROOM = "/ws/.builderforce/hq.room.json";
const BEFORE = "/ws/.builderforce/hq.room.before.json";
const standup = roomLayoutDesign("standup");
const kitchen = roomLayoutDesign("kitchen");
const write = (payload: Record<string, unknown>) => handleWorldRoomMessage({} as never, { type: "agentWorld.room.write", ...payload }, vi.fn());
async function read(): Promise<{ design: { layout: string } | null; before?: { layout: string } }> {
  const respond = vi.fn();
  await handleWorldRoomMessage({} as never, { type: "agentWorld.room.read", id: "r" }, respond);
  return respond.mock.calls[0]![2];
}

/** What is on disk, looked at without the host: the room, and the one kept before it. */
const layouts = async () => [ROOM, BEFORE].map((path) => { const text = files.get(path); return text && (JSON.parse(text) as { layout: string }).layout; });

beforeEach(async () => {
  files.clear();
  disk.writes.length = 0;
  disk.refused.clear();
  // The World opens: a replaced room the last test could not store is not owed to this one.
  await read();
  warn.mockClear();
});

it("regression: the replaced room is stored before the one that replaces it, and is there when the World opens again", async () => {
  await write({ design: standup });
  disk.writes.length = 0;
  await write({ design: kitchen, before: standup });
  expect(disk.writes).toEqual([BEFORE, ROOM]);
  await write({ design: kitchen });
  const reply = await read();
  expect([reply.design?.layout, reply.before?.layout]).toEqual(["kitchen", "standup"]);
});

it("regression: when the replaced room cannot be stored, the room is not written over, and the person is told", async () => {
  await write({ design: standup });
  const stored = files.get(ROOM);
  disk.refused.add(BEFORE);
  await write({ design: kitchen, before: standup });
  expect(files.get(ROOM)).toBe(stored);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("disk full"));
});

it("regression: a replaced room that could not be stored is tried again by every save until it is, and only then is the room written over", async () => {
  await write({ design: standup });
  disk.refused.add(BEFORE);
  await write({ design: kitchen, before: standup });
  // The World tells of the replaced room once: the next saves are plain edits.
  await write({ design: kitchen });
  expect((await layouts()).slice(0, 2)).toEqual(["standup", undefined]);
  disk.refused.clear();
  disk.writes.length = 0;
  await write({ design: kitchen });
  expect(disk.writes).toEqual([BEFORE, ROOM]);
  expect((await layouts()).slice(0, 2)).toEqual(["kitchen", "standup"]);
  disk.writes.length = 0;
  await write({ design: kitchen });
  expect(disk.writes).toEqual([ROOM]);
});

it("forgets the kept room when told to, also when there is none", async () => {
  await write({ design: kitchen, before: standup });
  await write({ design: kitchen, before: null });
  expect(files.has(BEFORE)).toBe(false);
  await write({ design: kitchen, before: null });
  expect(warn).not.toHaveBeenCalled();
  expect(await read()).not.toHaveProperty("before");
});

it("a kept room nobody can read never holds up the room itself", async () => {
  await write({ design: kitchen });
  files.set(BEFORE, "{ broken");
  expect((await read()).design?.layout).toBe("kitchen");
});
