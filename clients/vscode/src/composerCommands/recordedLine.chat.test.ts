import { describe, expect, it, vi } from "vitest";
import type { ComposerReply } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import { runRecordedComposerLine } from "./recordedLine";

const done: ComposerReply = { kind: "text", tone: "info", lines: ["done"] };

function ports(reply: Promise<ComposerReply>) {
  return {
    timeoutLine: (s: number) => `timed out after ${s}s`,
    host: { begin: vi.fn(async () => ({ handled: true as const, reply })) },
    persistence: {
      createChat: vi.fn(async () => ({ id: 7 })),
      sendMessages: vi.fn(async (_id: number, _rows: Array<{ role?: string; content?: string; eventKey?: string }>) => undefined),
    },
  };
}

describe("runRecordedComposerLine: where the line is recorded", () => {
  it("regression: with a chatId no chat is created; the line is recorded in that chat", async () => {
    const p = ports(Promise.resolve(done));
    const outcome = await runRecordedComposerLine("/launch x", p, 99);
    expect(p.persistence.createChat).not.toHaveBeenCalled();
    expect(p.persistence.sendMessages.mock.calls[0]?.[0]).toBe(99);
    expect(p.persistence.sendMessages.mock.calls[0]?.[1][0]).toMatchObject({ role: "user", content: "/launch x" });
    expect(outcome).toEqual({ handled: true, reply: done });
  });

  it("regression: without a chatId one new chat is created and used", async () => {
    const p = ports(Promise.resolve(done));
    await runRecordedComposerLine("/launch x", p);
    expect(p.persistence.createChat).toHaveBeenCalledTimes(1);
    expect(p.persistence.sendMessages.mock.calls[0]?.[0]).toBe(7);
  });
});

describe("runRecordedComposerLine: the wait for the reply is bounded", () => {
  it("regression: a reply that never comes resolves with an error reply and records a failure line in the chat", async () => {
    const p = ports(new Promise<ComposerReply>(() => undefined));
    const outcome = await runRecordedComposerLine("/launch x", { ...p, timeoutMs: 20, timeoutLine: (s) => `timed out after ${s}s` }, 99);
    expect(outcome).toEqual({ handled: true, reply: { kind: "text", tone: "error", lines: ["timed out after 0s"] } });
    const failure = p.persistence.sendMessages.mock.calls.map((c) => c[1][0]).find((row) => row?.eventKey?.endsWith(":timeout"));
    expect(failure).toMatchObject({ role: "assistant", content: "timed out after 0s" });
    expect(p.persistence.sendMessages.mock.calls.at(-1)?.[0]).toBe(99);
  });

  it("a reply inside the deadline is returned untouched, with no failure line", async () => {
    const p = ports(Promise.resolve(done));
    const outcome = await runRecordedComposerLine("/launch x", { ...p, timeoutMs: 1000 }, 99);
    expect(outcome).toEqual({ handled: true, reply: done });
    expect(p.persistence.sendMessages.mock.calls.some((c) => c[1][0]?.eventKey?.endsWith(":timeout"))).toBe(false);
  });
});
