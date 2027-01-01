import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The World room's host: `.builderforce/hq.room.json` read and written through the frames, Download / Upload through VS Code's
 * dialogs, a model stored through the account upload, and Sell asking a signed-out person to sign in.
 */

const files = vi.hoisted(() => new Map<string, Uint8Array>());
/** A size `stat` reports in place of the bytes' own (a huge file, without allocating one). */
const sizes = vi.hoisted(() => new Map<string, number>());
const fsCalls = vi.hoisted(() => ({ createDirectory: vi.fn(async (_uri: { path: string }) => undefined) }));
const dialogs = vi.hoisted(() => ({
  save: vi.fn(async (_options: unknown): Promise<{ path: string } | undefined> => undefined),
  open: vi.fn(async (_options: unknown): Promise<{ path: string }[] | undefined> => undefined),
}));
const messages = vi.hoisted(() => ({
  warn: vi.fn(async (..._args: unknown[]): Promise<string | undefined> => undefined),
  info: vi.fn(async (..._args: unknown[]): Promise<string | undefined> => undefined),
}));
const commands = vi.hoisted(() => ({ execute: vi.fn(async (..._args: unknown[]) => undefined) }));
const openExternal = vi.hoisted(() => vi.fn(async (_uri: unknown) => true));
const apiKey = vi.hoisted(() => ({ value: undefined as string | undefined }));
const upload = vi.hoisted(() => vi.fn(async (_secrets: unknown, file: { name: string; mime: string; bytes: Uint8Array }) => ({
  key: "k1", name: file.name, type: file.mime, url: `https://files.example/${file.name}`,
})));

vi.mock("vscode", () => {
  class FileSystemError extends Error {
    constructor(message: string, readonly code: string) { super(message); }
  }
  const uri = (path: string) => ({ path });
  return {
    l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
    Uri: {
      joinPath: (base: { path: string }, ...parts: string[]) => uri([base.path, ...parts].join("/")),
      parse: (value: string) => uri(value),
    },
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
        rename: async (from: { path: string }, to: { path: string }) => { files.set(to.path, files.get(from.path)!); files.delete(from.path); },
        createDirectory: fsCalls.createDirectory,
      },
    },
    ProgressLocation: { Notification: 15 },
    window: {
      withProgress: async (_options: unknown, task: () => Promise<unknown>) => task(),
      showSaveDialog: dialogs.save,
      showOpenDialog: dialogs.open,
      showWarningMessage: messages.warn,
      showInformationMessage: messages.info,
    },
    commands: { executeCommand: commands.execute },
    env: { openExternal },
  };
});
vi.mock("../gateway/gateway", () => ({
  getApiKey: async () => apiKey.value,
  getWebBaseUrl: () => "https://web.example",
}));
vi.mock("../host/hostIngress", () => ({ uploadToAccount: upload }));
const saleSession = vi.hoisted(() => vi.fn(async (_secrets: unknown, _design: unknown, _title: string) => ({ sessionId: "s-1", roomObjectId: "room-9" })));
vi.mock("../bfApi/creationSessions", () => ({ createRoomSaleSession: saleSession }));
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn() }));

import { ASSET_MAX_MODEL_BYTES } from "@builderforce/asset-limits";
import { MAX_FLOOR, ROOM_DESIGN_FILE_MAX_BYTES as MAX_BYTES, canvasRoomDesignFrom } from "@builderforce/creation-canvas-contract";
import { handleWorldRoomMessage, roomPublishUrl, worldRoomUri } from "./worldRoomHost";

const secrets = {} as never;
const design = { schemaVersion: 1, layout: "boardroom", floor: { width: 10, depth: 8 }, wall: { height: 3 }, furniture: [] };
const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

function call(msg: { type: string; id?: string } & Record<string, unknown>) {
  const respond = vi.fn();
  return { respond, done: handleWorldRoomMessage(secrets, msg, respond) };
}

beforeEach(() => {
  files.clear();
  sizes.clear();
  apiKey.value = undefined;
  for (const fn of [fsCalls.createDirectory, dialogs.save, dialogs.open, messages.warn, messages.info, commands.execute, openExternal, upload, saleSession]) fn.mockClear();
});

describe("handleWorldRoomMessage", () => {
  it("keeps the room at .builderforce/hq.room.json in the workspace", () => {
    expect(worldRoomUri()?.path).toBe("/ws/.builderforce/hq.room.json");
  });

  it("answers no design before the room was ever saved", async () => {
    const { respond, done } = call({ type: "agentWorld.room.read", id: "r1" });
    expect(await done).toBe(true);
    expect(respond).toHaveBeenCalledWith("r1", true, { design: null });
  });

  it("writes the design to the workspace file and reads it back", async () => {
    expect(await call({ type: "agentWorld.room.write", design }).done).toBe(true);
    expect(fsCalls.createDirectory).toHaveBeenCalledWith({ path: "/ws/.builderforce" });
    expect(JSON.parse(text(files.get("/ws/.builderforce/hq.room.json")))).toEqual(design);
    const { respond, done } = call({ type: "agentWorld.room.read", id: "r2" });
    await done;
    expect(respond).toHaveBeenCalledWith("r2", true, { design });
  });

  it("never writes something that is not a room", async () => {
    await call({ type: "agentWorld.room.write", design: { nope: true } }).done;
    expect(files.size).toBe(0);
  });

  it("regression: never writes over a room a newer version saved, and says so", async () => {
    const newer = new TextEncoder().encode(JSON.stringify({ ...design, schemaVersion: 99, rooftops: ["garden"] }));
    files.set("/ws/.builderforce/hq.room.json", newer);
    await call({ type: "agentWorld.room.write", design }).done;
    expect(files.get("/ws/.builderforce/hq.room.json")).toBe(newer);
    expect(messages.warn).toHaveBeenCalledWith(expect.stringContaining("saved by a newer version"));
  });

  it("regression: never writes a newer room it was handed, which it only read in part", async () => {
    await call({ type: "agentWorld.room.write", design: { ...design, schemaVersion: 99 } }).done;
    expect(files.size).toBe(0);
  });

  it("regression: never saves over a stored file nobody can read, and says so", async () => {
    files.set("/ws/.builderforce/hq.room.json", new TextEncoder().encode("{ broken"));
    await call({ type: "agentWorld.room.write", design }).done;
    expect(text(files.get("/ws/.builderforce/hq.room.json"))).toBe("{ broken");
    expect(messages.warn).toHaveBeenCalledWith(expect.stringContaining("hq.room.json is not a room design. Nothing is saved over this file."));
  });

  it("reports a stored file it cannot parse instead of treating it as empty", async () => {
    files.set("/ws/.builderforce/hq.room.json", new TextEncoder().encode("{ broken"));
    const { respond, done } = call({ type: "agentWorld.room.read", id: "r3" });
    await done;
    expect(respond).toHaveBeenCalledWith("r3", false, undefined, expect.stringContaining(".builderforce/hq.room.json"));
  });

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

  it("stores an uploaded model in the account and answers its URL", async () => {
    const base64 = Buffer.from("solid x").toString("base64");
    const { respond, done } = call({ type: "agentWorld.room.upload", id: "u1", name: "chair.glb", mime: "model/gltf-binary", base64 });
    await done;
    expect(text(upload.mock.calls[0]![1].bytes)).toBe("solid x");
    expect(respond).toHaveBeenCalledWith("u1", true, { url: "https://files.example/chair.glb" });
  });

  it("says why an upload failed and answers no URL", async () => {
    upload.mockRejectedValueOnce(new Error("Sign in to BuilderForce to attach chair.glb."));
    const { respond, done } = call({ type: "agentWorld.room.upload", id: "u2", name: "chair.glb", mime: "model/gltf-binary", base64: "" });
    await done;
    expect(messages.warn).toHaveBeenCalledWith("Sign in to BuilderForce to attach chair.glb.");
    expect(respond).toHaveBeenCalledWith("u2", true, { url: null });
  });

  it("regression: Sell while signed out shows the sign-in prompt and signs in when asked", async () => {
    messages.warn.mockResolvedValueOnce("Sign In");
    await call({ type: "agentWorld.room.sell", design }).done;
    expect(messages.warn).toHaveBeenCalledWith("Sign in to BuilderForce to sell this room.", "Sign In");
    expect(commands.execute).toHaveBeenCalledWith("builderforce.signIn");
    expect(saleSession).not.toHaveBeenCalled();
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("regression: Sell while signed in creates a board holding the room and opens its publish panel (no 'open the canvas and upload' detour)", async () => {
    apiKey.value = "key";
    await call({ type: "agentWorld.room.sell", design }).done;
    expect(saleSession).toHaveBeenCalledWith(secrets, design, "HQ room");
    expect(openExternal).toHaveBeenCalledWith({ path: "https://web.example/create/s-1?publish=room-9" });
    expect(messages.info).not.toHaveBeenCalled();
  });

  it("Sell sends nothing that is not a room", async () => {
    apiKey.value = "key";
    await call({ type: "agentWorld.room.sell", design: "nope" }).done;
    expect(saleSession).not.toHaveBeenCalled();
  });

  it("a failed sale reaches the panel's reporter", async () => {
    apiKey.value = "key";
    saleSession.mockRejectedValueOnce(new Error("/api/creation-sessions → HTTP 402 quota"));
    await expect(call({ type: "agentWorld.room.sell", design }).done).rejects.toThrow("402");
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("regression: the workspace file and a download hold the design as the contract reads it, never the raw webview object", async () => {
    const raw = { ...design, floor: { width: 500, depth: 8 }, stray: "<script>", furniture: [{ id: "x", kind: "nope" }] };
    await call({ type: "agentWorld.room.write", design: raw }).done;
    const stored = JSON.parse(text(files.get("/ws/.builderforce/hq.room.json")));
    expect(stored).toEqual(canvasRoomDesignFrom(raw));
    expect(stored.stray).toBeUndefined();
    expect(stored.floor.width).toBe(MAX_FLOOR);
    expect(stored.furniture).toEqual([]);
    dialogs.save.mockResolvedValueOnce({ path: "/home/me/raw.room.json" });
    await call({ type: "agentWorld.room.download", design: raw, fileName: "raw.room.json" }).done;
    expect(JSON.parse(text(files.get("/home/me/raw.room.json")))).toEqual(canvasRoomDesignFrom(raw));
  });

  it("regression: a stored room bigger than any room could be is refused before it is read", async () => {
    files.set("/ws/.builderforce/hq.room.json", new TextEncoder().encode(JSON.stringify(design)));
    sizes.set("/ws/.builderforce/hq.room.json", MAX_BYTES + 1);
    const { respond, done } = call({ type: "agentWorld.room.read", id: "big" });
    await done;
    expect(respond).toHaveBeenCalledWith("big", false, undefined, expect.stringContaining("hq.room.json is too big to be a room design."));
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

  it("regression: the webview gets the stored design as the contract reads it, never the raw object", async () => {
    const raw = { ...design, floor: { width: 500, depth: 8 }, stray: "<script>" };
    files.set("/ws/.builderforce/hq.room.json", new TextEncoder().encode(JSON.stringify(raw)));
    const { respond, done } = call({ type: "agentWorld.room.read", id: "norm" });
    await done;
    expect(respond).toHaveBeenCalledWith("norm", true, { design: canvasRoomDesignFrom(raw) });
  });

  it("regression: a sale with no room on the board says so in words, and opens nothing", async () => {
    apiKey.value = "key";
    saleSession.mockResolvedValueOnce({ sessionId: "s-1", roomObjectId: null } as never);
    await expect(call({ type: "agentWorld.room.sell", design }).done).rejects.toThrow("BuilderForce did not create the room to sell. Try again.");
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("regression: a publish panel the desktop app cannot open is reported without naming the editor", async () => {
    apiKey.value = "key";
    openExternal.mockResolvedValueOnce(false);
    await expect(call({ type: "agentWorld.room.sell", design }).done).rejects.toThrow("The desktop app could not open the BuilderForce publish panel.");
  });

  it("builds the publish deep link with both ids encoded", () => {
    expect(roomPublishUrl("https://web.example", "a b", "c/d")).toBe("https://web.example/create/a%20b?publish=c%2Fd");
  });

  it("leaves every other message to the panel", async () => {
    expect(await call({ type: "agentWorld.go", target: "x" }).done).toBe(false);
  });
});
