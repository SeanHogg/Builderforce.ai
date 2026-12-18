import { describe, expect, it, vi } from "vitest";
import { runRecordedComposerLine } from "./recordedLine";

function ports(order: string[], handled = true) {
  return {
    timeoutLine: (s: number) => `timed out after ${s}s`,
    host: {
      begin: vi.fn(async () => {
        order.push("begin");
        return handled ? { handled: true as const, reply: Promise.resolve({ kind: "text" as const, tone: "info" as const, lines: ["done"] }) } : { handled: false as const, text: "hi" };
      }),
    },
    persistence: {
      createChat: vi.fn(async () => { order.push("createChat"); return { id: 7 }; }),
      sendMessages: vi.fn(async (_id: number, rows: Array<{ role?: string; content?: string }>) => { order.push(`send:${rows[0]?.role ?? "?"}`); }),
    },
  };
}

describe("runRecordedComposerLine", () => {
  it("regression: the line is recorded in chat history BEFORE the host runs it", async () => {
    const order: string[] = [];
    const p = ports(order);
    const outcome = await runRecordedComposerLine("/scan", p);
    expect(order.slice(0, 3)).toEqual(["createChat", "send:user", "begin"]);
    expect(p.persistence.sendMessages.mock.calls[0]?.[1][0]).toMatchObject({ role: "user", content: "/scan" });
    expect(outcome).toEqual({ handled: true, reply: { kind: "text", tone: "info", lines: ["done"] } });
  });

  it("answers a non-command with its text", async () => {
    const outcome = await runRecordedComposerLine("hello", ports([], false));
    expect(outcome).toEqual({ handled: false, text: "hi" });
  });

  it("throws when the line cannot be recorded, without asking the host", async () => {
    const order: string[] = [];
    const p = ports(order);
    p.persistence.createChat.mockRejectedValueOnce(new Error("journal locked"));
    await expect(runRecordedComposerLine("/scan", p)).rejects.toThrow("journal locked");
    expect(p.host.begin).not.toHaveBeenCalled();
  });
});
