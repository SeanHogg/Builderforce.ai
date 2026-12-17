import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestPermissionRequest, SessionUpdate } from "@agentclientprotocol/sdk";

vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
}));
vi.mock("@seanhogg/builderforce-brain-embedded", async (importOriginal) => ({
  brainDispatchLineage: (await importOriginal<typeof import("@seanhogg/builderforce-brain-embedded")>()).brainDispatchLineage,
  stoppedTurnMetadata: () => '{"stoppedByUser":true}',
  steerMetadata: () => '{"midTurn":true}',
  AUTHORED_BY_META_KEY: "authoredBy",
  SUBAGENT_OF_META_KEY: "subagentOf",
  // A sub-agent's rows go to its owner's chat; a top-level run's to its own.
  savedChatOf: (key: number, lineage?: { rootChatId: number } | null) => lineage?.rootChatId ?? key,
}));
vi.mock("../host/hostLog", () => ({ hostLog: vi.fn() }));

import { AcpAuthRequiredError } from "../acp/acpErrors";
import type { AcpTurnInput } from "../acp/acpRuntimeClient";
import { createLocalAgentRuns, type LocalAgentRunPorts } from "./localAgentWebviewRun";

const DEFINITION = { id: "kimi", label: "Kimi", detectBin: "kimi", launch: { command: "kimi", args: ["acp"] }, env: {} };
const RESOLVED = { id: "kimi", label: "Kimi", detectBin: "kimi", spawn: { file: "/bin/kimi", args: ["acp"] }, env: {} };
const OPTIONS = [
  { optionId: "once", kind: "allow_once", name: "Allow" },
  { optionId: "no", kind: "reject_once", name: "Reject" },
];
const request = { sessionId: "s", toolCall: { toolCallId: "t1", title: "Edit a.ts", rawInput: { path: "a.ts" } }, options: OPTIONS } as unknown as RequestPermissionRequest;
const text = (t: string): SessionUpdate => ({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: t } });

function setup(overrides: Partial<LocalAgentRunPorts> = {}, turnBody?: (input: AcpTurnInput, write: (u: SessionUpdate) => void) => Promise<void>) {
  const broadcast = vi.fn();
  const release = vi.fn();
  const control = {
    signal: new AbortController(),
    text: vi.fn(),
    trace: vi.fn(),
    append: vi.fn(),
    correlate: vi.fn(),
    confirm: vi.fn(async () => true),
  };
  const store = {
    start: vi.fn(async (_chatId: number, engine: (c: never) => Promise<void>) => {
      await engine({ ...control, signal: control.signal.signal } as never);
      return true;
    }),
    stop: vi.fn(),
    confirm: vi.fn(),
  };
  const turns: AcpTurnInput[] = [];
  const pool = {
    runTurn: vi.fn(async (_id: string, _cwd: string, input: AcpTurnInput, write: (u: SessionUpdate) => void) => {
      turns.push(input);
      await (turnBody ?? (async (_i, w) => w(text("Hello"))))(input, write);
      return { sessionId: "sess-1", stopReason: "end_turn" as const };
    }),
  };
  const sessions = { get: vi.fn((): string | undefined => undefined), set: vi.fn(async () => undefined) };
  const persistence = { sendMessages: vi.fn(async () => [{ id: 5, role: "assistant", content: "Hello" }]) };
  const ports: LocalAgentRunPorts = {
    agents: { resolve: async () => RESOLVED, definition: async () => DEFINITION, unavailableDetail: async () => undefined },
    pool: pool as never,
    sessions,
    relay: () => ({ broadcast, release }),
    broadcast,
    store,
    persistence: persistence as never,
    cwd: () => "/ws",
    ...overrides,
  };
  return { runs: createLocalAgentRuns(ports), broadcast, release, control, store, pool, sessions, persistence, turns };
}

const START = { chatId: 3, localAgent: "kimi", systemPrompt: "", userTurn: "fix it", turnContext: "CTX", autoApprove: false, evermind: false };

beforeEach(() => vi.clearAllMocks());

describe("createLocalAgentRuns", () => {
  it("runs the turn through the agent, streams, saves the reply, remembers the session and settles", async () => {
    const { runs, broadcast, release, control, persistence, sessions, turns } = setup();
    // Undefined: no failure to report (a sub-agent on this agent settles as done).
    expect(await runs.start(START)).toBeUndefined();
    expect(turns[0]?.prompt).toEqual([{ type: "text", text: "fix it" }, { type: "text", text: "CTX" }]);
    expect(control.text).toHaveBeenCalledWith("Hello");
    expect(persistence.sendMessages).toHaveBeenCalledWith(3, [{ role: "assistant", content: "Hello" }]);
    expect(control.append).toHaveBeenCalledWith({ id: 5, role: "assistant", content: "Hello" });
    expect(sessions.set).toHaveBeenCalledWith(3, "kimi", "sess-1");
    expect(release).toHaveBeenCalledOnce();
    expect(broadcast).toHaveBeenLastCalledWith({ type: "run.settled", chatId: 3 });
  });

  it("regression: a sub-agent's reply is saved to its owner's chat, attributed to the child, not to its run key", async () => {
    const workflow = vi.fn();
    const { runs, persistence, control } = setup({ workflow: () => ({ workflow }) });
    const lineage = { rootChatId: 3, ownerKey: 3, ownerRunId: "owner-1", ownerName: "Lead", handle: "codex-1", label: "fix", agent: { ref: "acp:codex", name: "Codex" }, depth: 1 };
    expect(await runs.start({ ...START, runId: "child-1", chatId: -2_000_000_000, child: { lineage } })).toBeUndefined();
    expect(workflow).toHaveBeenCalled();
    for (const [span] of workflow.mock.calls) expect(span).toMatchObject({ runId: "child-1", parentRunId: "owner-1", owner: "Lead", depth: 1 });
    const metadata = JSON.stringify({ authoredBy: { kind: "agent", ref: "acp:codex", name: "Codex" }, subagentOf: { handle: "codex-1", owner: "Lead", label: "fix" } });
    expect(persistence.sendMessages).toHaveBeenCalledWith(3, [{ role: "assistant", content: "Hello", metadata }]);
    // The appended row is what the owner's report (`finalAnswerOf`) reads.
    expect(control.append).toHaveBeenCalledWith({ id: 5, role: "assistant", content: "Hello" });
  });

  it("asks once for a missing child report on the same session", async () => {
    const { runs, turns, pool } = setup();
    pool.runTurn.mockResolvedValueOnce({ sessionId: "empty", stopReason: "end_turn" });
    const lineage = { rootChatId: 3, ownerKey: 3, ownerName: "Lead", handle: "a1", label: "review", agent: { ref: "acp:kimi", name: "Kimi" }, depth: 1 };
    await runs.start({ ...START, chatId: -2, child: { lineage } });
    expect(pool.runTurn).toHaveBeenCalledTimes(2);
    expect(turns[0]).toMatchObject({ sessionId: "empty", prompt: [{ type: "text", text: expect.stringContaining("Write your report NOW") }] });
  });

  it("continues the chat's stored session for that agent", async () => {
    const { runs, sessions, turns } = setup();
    sessions.get.mockReturnValue("old-1");
    await runs.start(START);
    expect(sessions.get).toHaveBeenCalledWith(3, "kimi");
    expect(turns[0]?.sessionId).toBe("old-1");
  });

  it("announces a finished tool call as run.tool", async () => {
    const { runs, broadcast } = setup({}, async (_i, write) => {
      write({ sessionUpdate: "tool_call", toolCallId: "t1", title: "Edit a.ts", kind: "edit", status: "completed" });
    });
    await runs.start(START);
    expect(broadcast).toHaveBeenCalledWith({ type: "run.tool", chatId: 3, name: "Edit a.ts", mutating: true, remote: false, ok: true, label: "Edit a.ts" });
  });

  it("regression: an edit's first location rides on run.tool as path, so Written by is not empty", async () => {
    const { runs, broadcast } = setup({}, async (_i, write) => {
      write({ sessionUpdate: "tool_call", toolCallId: "t2", title: "Edit b.ts", kind: "edit", status: "completed", locations: [{ path: "src/b.ts" }] });
    });
    await runs.start(START);
    expect(broadcast).toHaveBeenCalledWith({ type: "run.tool", chatId: 3, name: "Edit b.ts", mutating: true, remote: false, ok: true, label: "Edit b.ts", path: "src/b.ts" });
  });

  it("asks the chat's approval card without Auto: ok selects allow_once, a decline reject_once", async () => {
    const answers: unknown[] = [];
    const { runs, control } = setup({}, async (input) => {
      answers.push(await input.permissions?.(request, "s"));
      control.confirm.mockResolvedValueOnce(false);
      answers.push(await input.permissions?.(request, "s"));
    });
    await runs.start(START);
    expect(control.confirm).toHaveBeenCalledWith({ name: "Edit a.ts", args: { path: "a.ts" } });
    expect(answers).toEqual([{ outcome: { outcome: "selected", optionId: "once" } }, { outcome: { outcome: "selected", optionId: "no" } }]);
  });

  it("answers allow_once with no card when the run's Auto switch is on", async () => {
    const answers: unknown[] = [];
    const { runs, control } = setup({}, async (input) => {
      answers.push(await input.permissions?.(request, "s"));
    });
    await runs.start({ ...START, autoApprove: true });
    expect(control.confirm).not.toHaveBeenCalled();
    expect(answers).toEqual([{ outcome: { outcome: "selected", optionId: "once" } }]);
  });

  it("refuses a read-only slice's file edits even with Auto on, and still allows its reads", async () => {
    const lineage = { rootChatId: 3, ownerKey: 3, ownerName: "Lead", handle: "codex-1", label: "review", agent: { ref: "acp:codex", name: "Codex" }, depth: 1 };
    const asKind = (kind: string) => ({ ...request, toolCall: { ...request.toolCall, kind } }) as RequestPermissionRequest;
    const answers: unknown[] = [];
    const { runs, control } = setup({}, async (input, write) => {
      answers.push(await input.permissions?.(asKind("edit"), "s"));
      answers.push(await input.permissions?.(asKind("read"), "s"));
      write(text("Review complete."));
    });
    await runs.start({ ...START, chatId: -2_000_000_000, autoApprove: true, child: { lineage, readOnly: true } });
    expect(control.confirm).not.toHaveBeenCalled();
    expect(answers).toEqual([{ outcome: { outcome: "selected", optionId: "no" } }, { outcome: { outcome: "selected", optionId: "once" } }]);

    answers.length = 0;
    await runs.start({ ...START, chatId: -2_000_000_001, autoApprove: true, child: { lineage } });
    expect(answers[0]).toEqual({ outcome: { outcome: "selected", optionId: "once" } });
  });

  it("applies an Auto flipped on mid-run to the next approval and answers the pending one", async () => {
    const answers: unknown[] = [];
    const flipped: boolean[] = [];
    const { runs, control, store } = setup({}, async (input) => {
      flipped.push(runs.setAutoApprove(3, true));
      answers.push(await input.permissions?.(request, "s"));
    });
    await runs.start(START);
    expect(flipped).toEqual([true]);
    expect(store.confirm).toHaveBeenCalledWith(3, true);
    expect(control.confirm).not.toHaveBeenCalled();
    expect(answers).toEqual([{ outcome: { outcome: "selected", optionId: "once" } }]);
  });

  it("cancels an approval that Stop declined", async () => {
    const answers: unknown[] = [];
    const { runs, control } = setup({}, async (input) => {
      control.signal.abort();
      answers.push(await input.permissions?.(request, "s"));
    });
    await runs.start(START);
    expect(answers).toEqual([{ outcome: { outcome: "cancelled" } }]);
  });

  it("saves a stopped reply with the stopped marker and settles instead of failing", async () => {
    const { runs, broadcast, persistence, control } = setup({}, async (_i, write) => {
      write(text("partial"));
      control.signal.abort();
      throw new Error("cancelled");
    });
    await runs.start(START);
    expect(persistence.sendMessages).toHaveBeenCalledWith(3, [{ role: "assistant", content: "partial", metadata: '{"stoppedByUser":true}' }]);
    expect(broadcast).toHaveBeenLastCalledWith({ type: "run.settled", chatId: 3 });
  });

  it("fails with a message naming the agent when it is not available", async () => {
    const { runs, broadcast, pool, release } = setup({
      agents: { resolve: async () => undefined, definition: async () => DEFINITION, unavailableDetail: async () => '"kimi" was not found on PATH' },
    });
    await runs.start(START);
    expect(pool.runTurn).not.toHaveBeenCalled();
    expect(broadcast).toHaveBeenLastCalledWith({ type: "run.failed", chatId: 3, error: 'The Kimi agent is not available: "kimi" was not found on PATH' });
    expect(release).toHaveBeenCalledOnce();
  });

  it("fails with the sign-in remedy when the agent needs authentication", async () => {
    const { runs, broadcast, persistence } = setup({}, async () => {
      throw new AcpAuthRequiredError("Authentication required");
    });
    await runs.start(START);
    expect(broadcast).toHaveBeenLastCalledWith({
      type: "run.failed", chatId: 3,
      error: "Kimi needs you to sign in. Run `kimi` in a terminal to sign in, then send your message again.",
    });
    expect(persistence.sendMessages).not.toHaveBeenCalled();
  });

  it("fails when no folder is open, and when the chat already has a run", async () => {
    const noFolder = setup({ cwd: () => undefined });
    await noFolder.runs.start(START);
    expect(noFolder.broadcast).toHaveBeenLastCalledWith({ type: "run.failed", chatId: 3, error: "Open a folder to run Kimi." });

    const busy = setup();
    busy.store.start.mockResolvedValueOnce(false);
    await busy.runs.start(START);
    expect(busy.broadcast).toHaveBeenLastCalledWith({ type: "run.failed", chatId: 3, error: "This chat is still working on an earlier message." });
  });

  it("answers the Stop / confirm / Auto verbs only for a chat it is running", async () => {
    const { runs, store } = setup();
    expect(runs.stop(3)).toBe(false);
    expect(runs.confirm(3, true)).toBe(false);
    expect(runs.setAutoApprove(3, true)).toBe(false);
    expect(store.stop).not.toHaveBeenCalled();

    let inRun: boolean[] = [];
    const live = setup({}, async () => {
      inRun = [live.runs.stop(3), live.runs.confirm(3, false)];
    });
    await live.runs.start(START);
    expect(inRun).toEqual([true, true]);
    expect(live.store.stop).toHaveBeenCalledWith(3);
    expect(live.store.confirm).toHaveBeenCalledWith(3, false);
    expect(live.runs.stop(3)).toBe(false);
  });

  it("queues steered words during a turn and sends them as the next prompt on the same session once it ends", async () => {
    let calls = 0;
    const { runs, turns, broadcast } = setup({}, async () => {
      if (++calls === 1) {
        runs.steer(3, "also add tests");
        runs.steer(3, "and docs");
      }
    });
    await runs.start(START);
    expect(turns).toHaveLength(2);
    expect(turns[0]?.prompt).toEqual([{ type: "text", text: "fix it" }, { type: "text", text: "CTX" }]);
    expect(turns[1]?.prompt).toEqual([{ type: "text", text: "also add tests\n\nand docs" }]);
    expect(broadcast).toHaveBeenLastCalledWith({ type: "run.settled", chatId: 3 });
  });

  it("saves the steered words as a user row before the follow-up turn", async () => {
    let calls = 0;
    const { runs, control, persistence } = setup({}, async () => {
      if (++calls === 1) runs.steer(3, "also add tests");
    });
    await runs.start(START);
    expect(persistence.sendMessages).toHaveBeenCalledWith(3, [{ role: "user", content: "also add tests", metadata: '{"midTurn":true}' }]);
    expect(control.append).toHaveBeenCalledWith({ id: 5, role: "assistant", content: "Hello" });
  });

  it("regression: a refused second start leaves the live run's watch, ownership and queue intact", async () => {
    let inner: Promise<string | undefined> | undefined;
    let ownedAfter: boolean | undefined;
    let releasedDuring = -1;
    let turnsRun = 0;
    const { runs, release, broadcast, store, turns } = setup({}, async () => {
      if (++turnsRun !== 1) return;
      runs.steer(3, "queued");
      inner = runs.start(START);
      await inner;
      releasedDuring = release.mock.calls.length;
      ownedAfter = runs.owns(3);
    });
    await runs.start(START);
    expect(broadcast).toHaveBeenCalledWith({ type: "run.failed", chatId: 3, error: "This chat is still working on an earlier message." });
    expect(releasedDuring).toBe(0);
    expect(ownedAfter).toBe(true);
    expect(store.start).toHaveBeenCalledTimes(1);
    expect(turns).toHaveLength(2);
  });

  it("owns only a live chat, ignores steers for any other, and drops queued words when the turn fails", async () => {
    const idle = setup();
    expect(idle.runs.owns(3)).toBe(false);
    idle.runs.steer(3, "ignored");
    await idle.runs.start(START);
    expect(idle.turns).toHaveLength(1);

    const owned: boolean[] = [];
    const failing = setup({}, async () => {
      owned.push(failing.runs.owns(3));
      failing.runs.steer(3, "lost");
      throw new Error("boom");
    });
    await failing.runs.start(START);
    expect(owned).toEqual([true]);
    expect(failing.turns).toHaveLength(1);
  });
});
