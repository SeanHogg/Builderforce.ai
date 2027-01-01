import { beforeEach, describe, expect, it, vi } from "vitest";

/** The export frame at the host: where an exported model is written. */

vi.mock("vscode", async () => (await import("./roomWorkspace.test-util")).vscodeModule);
vi.mock("../diagnostics/errorReporter", () => ({ logLine: vi.fn() }));

import { disk, resetWorkspace, saveDialog, told } from "./roomWorkspace.test-util";
import { handleWorldRoomMessage } from "./worldRoomHost";

beforeEach(() => resetWorkspace());

describe("an exported 3D model", () => {
  const glb = Buffer.concat([Buffer.from("glTF"), Buffer.alloc(8, 7)]);
  const exported = (fileName: unknown) => handleWorldRoomMessage({} as never, { type: "agentWorld.room.export", base64: glb.toString("base64"), fileName }, vi.fn());

  it("is offered under its own name, as a 3D model, in the workspace", async () => {
    await exported("upstairs.glb");
    expect(saveDialog).toHaveBeenCalledWith(expect.objectContaining({ defaultUri: { path: "/ws/upstairs.glb" }, filters: { "3D model": ["glb"] } }));
  });

  it.each(["../../etc/passwd", "office.exe", "/root/office.glb", undefined])("does not let the webview name a path or another kind of file: %s", async (fileName) => {
    await exported(fileName);
    expect(saveDialog).toHaveBeenCalledWith(expect.objectContaining({ defaultUri: { path: "/ws/office.glb" } }));
  });

  it("says which file could not be written, and why", async () => {
    saveDialog.mockResolvedValueOnce({ path: "/full/office.glb" });
    disk.refused.add("/full/office.glb");
    await expect(exported("office.glb")).resolves.toBe(true);
    expect(told.warning).toHaveBeenCalledWith("office.glb could not be saved: disk full");
    expect(disk.files.size).toBe(0);
  });
});
