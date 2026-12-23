import { beforeEach, describe, expect, it, vi } from "vitest";
import { canvasRoomDesignFrom, roomLayoutDesign } from "@builderforce/creation-canvas-contract";

const authed = vi.hoisted(() => vi.fn());
vi.mock("./transport", () => ({ authed }));
vi.mock("vscode", () => ({ l10n: { t: (message: string) => `(l10n) ${message}` } }));

import { createRoomSaleSession, roomSaleKey } from "./creationSessions";

const secrets = {} as never;
const design = roomLayoutDesign("kitchen");

beforeEach(() => authed.mockReset());

describe("createRoomSaleSession", () => {
  it("posts the normalised room design with its sale key and answers the board and its room card", async () => {
    authed.mockResolvedValue({ session: { id: "s-1", title: "HQ room", revision: 1 }, roomObjectId: "room-9" });
    expect(await createRoomSaleSession(secrets, { ...design, stray: true }, "HQ room")).toEqual({ sessionId: "s-1", roomObjectId: "room-9" });
    const [, path, init] = authed.mock.calls[0]!;
    expect(path).toBe("/api/creation-sessions");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Idempotency-Key": roomSaleKey(canvasRoomDesignFrom(design)) });
    expect(JSON.parse(init.body as string)).toEqual({ title: "HQ room", roomDesign: canvasRoomDesignFrom(design) });
  });

  it("regression: selling the same room twice sends the same key (one board); a changed room a new one", async () => {
    authed.mockResolvedValue({ session: { id: "s-1" }, roomObjectId: "room-9" });
    await createRoomSaleSession(secrets, design, "HQ room");
    await createRoomSaleSession(secrets, JSON.parse(JSON.stringify(design)), "HQ room");
    const keys = authed.mock.calls.map(([, , init]) => (init.headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys[0]).toBe(keys[1]);
    expect(roomSaleKey(canvasRoomDesignFrom(roomLayoutDesign("boardroom")))).not.toBe(keys[0]);
  });

  it("regression: says when the editor is not signed in, in the person's language", async () => {
    authed.mockResolvedValue(undefined);
    await expect(createRoomSaleSession(secrets, design, "HQ room")).rejects.toThrow("(l10n) You're not signed in to BuilderForce.");
  });

  it("answers no room card when the API made none (the caller words it)", async () => {
    authed.mockResolvedValue({ session: { id: "s-1" } });
    expect(await createRoomSaleSession(secrets, design, "HQ room")).toEqual({ sessionId: "s-1", roomObjectId: null });
  });
});
