import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The World room's host: Download / Upload through VS Code's dialogs, and an exported 3D model saved where the person picks. What the
 * opened folder kept is `folderOffice.regression.test.ts`.
 */

const files = vi.hoisted(() => new Map<string, Uint8Array>());
/** A size `stat` reports in place of the bytes' own (a huge file, without allocating one). */
const sizes = vi.hoisted(() => new Map<string, number>());
const dialogs = vi.hoisted(() => ({
  save: vi.fn(async (_options: unknown): Promise<{ path: string } | undefined> => undefined),
  open: vi.fn(async (_options: unknown): Promise<{ path: string }[] | undefined> => undefined),
}));
const messages = vi.hoisted(() => ({
  warn: vi.fn(async (..._args: unknown[]): Promise<string | undefined> => undefined),
  info: vi.fn(async (..._args: unknown[]): Promise<string | undefined> => undefined),
}));

vi.mock("vscode", () => {
  class FileSystemError extends Error {
    constructor(message: string, readonly code: string) { super(message); }
  }
  const uri = (path: string) => ({ path });
  return {
    l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
    Uri: { joinPath: (base: { path: string }, ...parts: string[]) => uri([base.path, ...parts].join("/")) },
    FileSystemError,
    workspace: {
      workspaceFolders: [{ uri: uri("/ws") }],
      fs: {
        readFile: async ({ path }: { path: string }) => {
          const bytes = files.get(path);
          if (!bytes) throw new FileSystemError(`${path} not found`, "FileNotFound");
          return bytes;
        },
        stat: async ({ path }: { path: string }) => {
          const bytes = files.get(path);
          if (!bytes) throw new FileSystemError(`${path} not found`, "FileNotFound");
          return { size: sizes.get(path) ?? bytes.length };
        },
        writeFile: async ({ path }: { path: string }, bytes: Uint8Array) => { files.set(path, bytes); },
      },
    },
    window: {
      showSaveDialog: dialogs.save,
      showOpenDialog: dialogs.open,
      showWarningMessage: messages.warn,
      showInformationMessage: messages.info,
    },
  };
});
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn() }));

import { ASSET_MAX_MODEL_BYTES } from "@builderforce/asset-limits";
import { ROOM_DESIGN_FILE_MAX_BYTES as MAX_BYTES, canvasRoomDesignFrom } from "@builderforce/creation-canvas-contract";
import { handleWorldRoomMessage } from "./worldRoomHost";

const design = { schemaVersion: 1, layout: "boardroom", floor: { width: 10, depth: 8 }, wall: { height: 3 }, furniture: [] };
const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

function call(msg: { type: string; id?: string } & Record<string, unknown>) {
  const respond = vi.fn();
  return { respond, done: handleWorldRoomMessage({} as never, msg, respond) };
}

beforeEach(() => {
  files.clear();
  sizes.clear();
  for (const fn of [dialogs.save, dialogs.open, messages.warn, messages.info]) fn.mockClear();
});

describe("handleWorldRoomMessage", () => {
  it("downloads through the save dialog, to the file the person picks", async () => {
    dialogs.save.mockResolvedValueOnce({ path: "/home/me/hq.room.json" });
    await call({ type: "agentWorld.room.download", design, fileName: "hq.room.json" }).done;
    expect(dialogs.save).toHaveBeenCalledWith(expect.objectContaining({ defaultUri: { path: "/ws/hq.room.json" } }));
    expect(JSON.parse(text(files.get("/home/me/hq.room.json")))).toEqual(design);
  });

  it("does not let the webview name a path for the download", async () => {
    await call({ type: "agentWorld.room.download", design, fileName: "../../etc/passwd" }).done;
    expect(dialogs.save).toHaveBeenCalledWith(expect.objectContaining({ defaultUri: { path: "/ws/room.room.json" } }));
  });

  describe("an exported 3D model", () => {
    const glb = Buffer.concat([Buffer.from("glTF"), Buffer.alloc(8)]);
    const exported = (base64?: string) => call({ type: "agentWorld.room.export", fileName: "office.glb", ...(base64 === undefined ? {} : { base64 }) }).done;

    it("is written where the person picks, with nothing more to say", async () => {
      dialogs.save.mockResolvedValueOnce({ path: "/home/me/office.glb" });
      await exported(glb.toString("base64"));
      expect(Buffer.from(files.get("/home/me/office.glb")!)).toEqual(glb);
      expect(messages.warn).not.toHaveBeenCalled();
      expect(messages.info).not.toHaveBeenCalled();
    });

    it("regression: says so when the save was cancelled", async () => {
      await exported(glb.toString("base64"));
      expect(files.size).toBe(0);
      expect(messages.info).toHaveBeenCalledWith("The 3D model was not saved.");
    });

    it("regression: says why a file that is missing, not a model, or too large was not saved, and asks for no place", async () => {
      await exported();
      expect(messages.warn).toHaveBeenLastCalledWith(expect.stringContaining("did not arrive"));
      await exported(Buffer.from("solid chair, not binary glTF").toString("base64"));
      expect(messages.warn).toHaveBeenLastCalledWith(expect.stringContaining("is not a 3D model"));
      await exported(Buffer.concat([glb], ASSET_MAX_MODEL_BYTES + 1).toString("base64"));
      expect(messages.warn).toHaveBeenLastCalledWith(expect.stringContaining("is larger than 50"));
      expect(dialogs.save).not.toHaveBeenCalled();
      expect(files.size).toBe(0);
    });
  });

  it("uploads a design through the open dialog, and answers null when cancelled", async () => {
    files.set("/home/me/kitchen.room.json", new TextEncoder().encode(JSON.stringify(design)));
    dialogs.open.mockResolvedValueOnce([{ path: "/home/me/kitchen.room.json" }]);
    const picked = call({ type: "agentWorld.room.open", id: "o1" });
    await picked.done;
    expect(picked.respond).toHaveBeenCalledWith("o1", true, { design });
    const cancelled = call({ type: "agentWorld.room.open", id: "o2" });
    await cancelled.done;
    expect(cancelled.respond).toHaveBeenCalledWith("o2", true, { design: null });
  });

  it("regression: a download holds the design as the contract reads it, never the raw webview object", async () => {
    const raw = { ...design, floor: { width: 500, depth: 8 }, stray: "<script>", furniture: [{ id: "x", kind: "nope" }] };
    dialogs.save.mockResolvedValueOnce({ path: "/home/me/raw.room.json" });
    await call({ type: "agentWorld.room.download", design: raw, fileName: "raw.room.json" }).done;
    expect(JSON.parse(text(files.get("/home/me/raw.room.json")))).toEqual(canvasRoomDesignFrom(raw));
  });

  it("regression: a picked file that is too big, or not a room, never reaches the webview", async () => {
    files.set("/home/me/huge.room.json", new TextEncoder().encode(JSON.stringify(design)));
    sizes.set("/home/me/huge.room.json", MAX_BYTES + 1);
    dialogs.open.mockResolvedValueOnce([{ path: "/home/me/huge.room.json" }]);
    const huge = call({ type: "agentWorld.room.open", id: "o-big" });
    await huge.done;
    expect(huge.respond).toHaveBeenCalledWith("o-big", false, undefined, "huge.room.json is too big to be a room design.");
    files.set("/home/me/empty.room.json", new TextEncoder().encode("{}"));
    dialogs.open.mockResolvedValueOnce([{ path: "/home/me/empty.room.json" }]);
    const empty = call({ type: "agentWorld.room.open", id: "o-empty" });
    await empty.done;
    expect(empty.respond).toHaveBeenCalledWith("o-empty", false, undefined, "empty.room.json is not a room design.");
  });

  it("regression: the open dialog starts at the office this folder kept, so it can always be brought back by hand", async () => {
    await call({ type: "agentWorld.room.open", id: "none" }).done;
    expect(dialogs.open.mock.lastCall![0]).not.toHaveProperty("defaultUri");
    files.set("/ws/.builderforce/hq.room.json", new TextEncoder().encode(JSON.stringify(design)));
    await call({ type: "agentWorld.room.open", id: "kept" }).done;
    expect(dialogs.open).toHaveBeenLastCalledWith(expect.objectContaining({ defaultUri: { path: "/ws/.builderforce/hq.room.json" } }));
  });

  it("leaves every other message to the panel", async () => {
    expect(await call({ type: "agentWorld.go", target: "x" }).done).toBe(false);
  });
});
