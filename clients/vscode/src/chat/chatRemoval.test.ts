import { describe, expect, it, vi } from "vitest";
import { removeLocalChat } from "./chatRemoval";

function ports(order: string[]) {
  return {
    runHost: { chatClosed: vi.fn((id: number) => { order.push(`stop:${id}`); }) },
    persistence: {
      deleteChat: vi.fn(async (id: number) => { order.push(`delete:${id}`); }),
      archiveChat: vi.fn(async (id: number) => { order.push(`archive:${id}`); }),
    },
    notifyChatDeleted: vi.fn((id: number) => { order.push(`notify:${id}`); }),
  };
}

describe("removeLocalChat", () => {
  it("regression: a delete stops the chat's runs BEFORE persistence deletes it, then notifies the panels", async () => {
    const order: string[] = [];
    await removeLocalChat("delete", 5, ports(order));
    expect(order).toEqual(["stop:5", "delete:5", "notify:5"]);
  });

  it("regression: an archive stops the chat's runs BEFORE persistence archives it, then notifies the panels", async () => {
    const order: string[] = [];
    const p = ports(order);
    await removeLocalChat("archive", 6, p);
    expect(order).toEqual(["stop:6", "archive:6", "notify:6"]);
    expect(p.persistence.deleteChat).not.toHaveBeenCalled();
  });

  it("regression: a chat that never spawned (host knows nothing of it) is still told to stop, before persistence", async () => {
    const order: string[] = [];
    const p = ports(order);
    await removeLocalChat("delete", 9, p);
    expect(p.runHost.chatClosed).toHaveBeenCalledWith(9);
    expect(order[0]).toBe("stop:9");
  });

  it("with no active run host the chat is still persisted and the panels told", async () => {
    const order: string[] = [];
    const { runHost: _unused, ...rest } = ports(order);
    await removeLocalChat("delete", 3, rest);
    expect(order).toEqual(["delete:3", "notify:3"]);
  });

  it("regression: a failed persist surfaces (the runs are already stopped) and the panels are not told the chat is gone", async () => {
    const order: string[] = [];
    const p = ports(order);
    p.persistence.deleteChat.mockRejectedValueOnce(new Error("disk"));
    await expect(removeLocalChat("delete", 4, p)).rejects.toThrow("disk");
    expect(order).toEqual(["stop:4"]);
  });
});
