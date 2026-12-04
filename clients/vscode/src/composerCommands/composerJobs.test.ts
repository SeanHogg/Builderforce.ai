import { describe, expect, it, vi } from "vitest";
import { parseComposerCommandRow } from "@seanhogg/builderforce-brain-embedded";
import { startComposerJob } from "./composerJobs";
import type { ComposerStarted } from "./host";
import type { ComposerJobReply, ComposerReply } from "./reply";
import type { ReplyRow } from "./replyRow";

const done: ComposerReply = { kind: "text", tone: "info", lines: ["Started app"], link: "https://127.0.0.1:1/#token=t" };

function setup(started: ComposerStarted | Error) {
  const begin = vi.fn(async (_line: string) => {
    if (started instanceof Error) throw started;
    return started;
  });
  const posted: ComposerJobReply[] = [];
  const recorded: Array<{ chatId: number; row: ReplyRow }> = [];
  const report = vi.fn();
  const ports = {
    host: { begin },
    post: (frame: ComposerJobReply) => { posted.push(frame); },
    record: async (chatId: number, row: ReplyRow) => { recorded.push({ chatId, row }); },
    newJobId: () => "job-gen",
    report,
  };
  return { ports, posted, recorded, report };
}

describe("startComposerJob", () => {
  it("regression: a command line is acknowledged at once with its jobId and its reply is recorded and pushed later", async () => {
    let finish!: (reply: ComposerReply) => void;
    const reply = new Promise<ComposerReply>((resolve) => { finish = resolve; }); // a command waiting on the person
    const { ports, posted, recorded } = setup({ handled: true, reply });

    const ack = await startComposerJob({ line: "/launch", chatId: 7, jobId: "run-1" }, ports);

    expect(ack).toEqual({ handled: true, jobId: "run-1" });
    expect(posted).toEqual([]); // acknowledged while the command is still running
    expect(recorded).toEqual([]);
    finish(done);
    await vi.waitFor(() => expect(posted).toEqual([{ jobId: "run-1", reply: done, recorded: true }]));
    // The pushed reply keeps the full link; the row never has the token.
    expect(recorded).toHaveLength(1);
    expect(recorded[0]!.chatId).toBe(7);
    expect(parseComposerCommandRow(recorded[0]!.row)).toMatchObject({ kind: "reply", jobId: "run-1" });
    expect(recorded[0]!.row.content + recorded[0]!.row.metadata).not.toContain("#token");
  });

  it("regression: the reply is recorded in the chat with the panel closed — the host needs no webview to do it", async () => {
    const { ports, recorded } = setup({ handled: true, reply: Promise.resolve(done) });
    ports.post = () => { throw new Error("the webview is gone"); };
    await startComposerJob({ line: "/launch", chatId: 3, jobId: "run-2" }, ports);
    await vi.waitFor(() => expect(recorded.map((entry) => entry.row.eventKey)).toEqual(["composer:run-2:reply"]));
  });

  it("pushes the reply unrecorded (so the surface shows it) when the row could not be written, and reports it", async () => {
    const { ports, posted, report } = setup({ handled: true, reply: Promise.resolve(done) });
    ports.record = async () => { throw new Error("journal locked"); };
    await startComposerJob({ line: "/launch", chatId: 3, jobId: "run-3" }, ports);
    await vi.waitFor(() => expect(posted).toEqual([{ jobId: "run-3", reply: done, recorded: false }]));
    expect(report).toHaveBeenCalledWith(expect.stringContaining("journal locked"));
  });

  it("pushes without recording when the caller names no chat, and makes an id when it names none", async () => {
    const { ports, posted, recorded } = setup({ handled: true, reply: Promise.resolve(done) });
    expect(await startComposerJob({ line: "/launch" }, ports)).toEqual({ handled: true, jobId: "job-gen" });
    await vi.waitFor(() => expect(posted).toEqual([{ jobId: "job-gen", reply: done, recorded: false }]));
    expect(recorded).toEqual([]);
  });

  it("replaces a job id that is not a short token", async () => {
    const { ports } = setup({ handled: true, reply: Promise.resolve(done) });
    expect(await startComposerJob({ line: "/launch", jobId: "a:b/../c" }, ports)).toEqual({ handled: true, jobId: "job-gen" });
  });

  it("answers a line that is not a command without a job, carrying the escape's one-slash text", async () => {
    const { ports, posted, recorded } = setup({ handled: false, text: "/help me" });
    expect(await startComposerJob({ line: "//help me", chatId: 1, jobId: "x" }, ports)).toEqual({ handled: false, text: "/help me" });
    expect(await startComposerJob({ line: "hi" }, setup({ handled: false }).ports)).toEqual({ handled: false });
    expect(posted).toEqual([]);
    expect(recorded).toEqual([]);
  });

  it("regression: a command that throws records and pushes an error reply and reports it, never silence", async () => {
    const { ports, posted, recorded, report } = setup({ handled: true, reply: Promise.reject(new Error("dist missing")) });
    expect(await startComposerJob({ line: "/launch", chatId: 2, jobId: "run-4" }, ports)).toEqual({ handled: true, jobId: "run-4" });
    const error: ComposerReply = { kind: "text", tone: "error", lines: ["dist missing"] };
    await vi.waitFor(() => expect(posted).toEqual([{ jobId: "run-4", reply: error, recorded: true }]));
    expect(recorded[0]!.row.content).toBe("dist missing");
    expect(report).toHaveBeenCalledWith("[composer] /launch: dist missing");
  });

  it("answers a line the registry could not be read for as the job's error reply", async () => {
    const { ports, posted } = setup(new Error("registry unavailable"));
    expect(await startComposerJob({ line: "/launch", chatId: 2, jobId: "run-5" }, ports)).toEqual({ handled: true, jobId: "run-5" });
    await vi.waitFor(() => expect(posted[0]).toMatchObject({ jobId: "run-5", reply: { tone: "error", lines: ["registry unavailable"] } }));
  });
});
