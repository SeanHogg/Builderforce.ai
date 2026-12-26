/**
 * The selection's named inputs (`policy/tools/selectionInputs.ts`): the pins (read once per transcript row, `calledNames`, with
 * the transcript's rewrite epoch, `transcriptEpoch.ts`), the catalog request, the signature, and the turn's kept selection.
 */
import { describe, expect, it } from "vitest";
import type { RunEvent, RunMessage, RunPorts } from "../../src/contract.js";
import { applyCompaction } from "../../src/runContext.js";
import { runAgent } from "../../src/runAgent.js";
import { freshState } from "../../src/runState.js";
import { transcriptEpoch, transcriptRewritten } from "../../src/transcriptEpoch.js";
import {
  SIGNOFF_TOOL, calledNames, catalogRequest, pinnedNames, selectionSignature, turnSelection,
} from "../../src/policy/tools/selectionInputs.js";
import { TEST_POLICY, policyCtx, schemas } from "../support/policyContext.js";

const assistant = (...names: string[]): RunMessage => ({ role: "assistant", content: "", toolCalls: names.map((name, i) => ({ id: `c${i}`, name, arguments: "{}" })) });
const list = (names: ReadonlySet<string>) => [...names];

describe("pinnedNames / catalogRequest", () => {
  it("pins the loaded tools first, then every called name in first-called order, once", () => {
    const ctx = policyCtx({ messages: [assistant("read_file", "edit_file"), assistant("read_file", "run_checks")] });
    ctx.state.loadedTools = ["web_fetch", "edit_file"];
    expect(pinnedNames(ctx)).toEqual(["web_fetch", "edit_file", "read_file", "run_checks"]);
  });

  it("requires the sign-off tool of a run that owes one, appended to the pins; the prompt joins persona and task", () => {
    const ctx = policyCtx({ policy: { signoff: true } as never, task: { prompt: "Fix it", persona: "Reviewer", dispatch: { source: "chat" } }, messages: [assistant("read_file")] });
    expect(catalogRequest(ctx)).toEqual({ pinned: ["read_file", SIGNOFF_TOOL], required: [SIGNOFF_TOOL], prompt: "Reviewer\nFix it" });
    expect(catalogRequest(policyCtx())).toEqual({ pinned: [], required: [], prompt: "Fix the handler" });
  });
});

describe("transcriptEpoch", () => {
  it("starts at 0, counts each in-place rewrite, and is per array", () => {
    const a: RunMessage[] = [];
    const b: RunMessage[] = [];
    expect(transcriptEpoch(a)).toBe(0);
    transcriptRewritten(a);
    transcriptRewritten(a);
    expect(transcriptEpoch(a)).toBe(2);
    expect(transcriptEpoch(b)).toBe(0);
  });

  it("is bumped by applyCompaction, the one in-place rewrite of the run's transcript", () => {
    const messages: RunMessage[] = [{ role: "user", content: "go" }];
    const state = freshState(TEST_POLICY);
    applyCompaction(state, { messages, tools: [] }, { messages: [{ role: "user", content: "go" }], dropped: 0, noteOnly: true }, 1);
    expect(transcriptEpoch(messages)).toBe(1);
  });
});

describe("calledNames: each row's calls are read once per transcript", () => {
  /** A row whose `toolCalls` reads are counted. */
  const counted = (reads: { n: number }, ...names: string[]): RunMessage => {
    const row = assistant(...names);
    const calls = row.toolCalls;
    Object.defineProperty(row, "toolCalls", { get: () => { reads.n += 1; return calls; }, enumerable: true });
    return row;
  };
  const compact = (messages: RunMessage[], rows: RunMessage[]) =>
    applyCompaction(freshState(TEST_POLICY), { messages, tools: [] }, { messages: rows, dropped: 1 }, 1);

  it("keeps first-called order and reads only the rows appended since the last pass", () => {
    const reads = { n: 0 };
    const transcript: RunMessage[] = [counted(reads, "read_file", "edit_file")];
    expect(list(calledNames(transcript))).toEqual(["read_file", "edit_file"]);
    expect(reads.n).toBe(1);
    expect(list(calledNames(transcript))).toEqual(["read_file", "edit_file"]);
    expect(reads.n).toBe(1);
    transcript.push({ role: "tool", content: "ok", toolCallId: "c0" }, counted(reads, "run_checks", "read_file"));
    expect(list(calledNames(transcript))).toEqual(["read_file", "edit_file", "run_checks"]);
    expect(reads.n).toBe(2);
  });

  it("regression: a compaction that keeps the length and the last row is still read again (the epoch), giving the full walk's names", () => {
    const user: RunMessage = { role: "user", content: "go" };
    const last = assistant("web_fetch");
    const transcript: RunMessage[] = [user, assistant("read_file"), { role: "tool", content: "ok", toolCallId: "c0" }, last];
    expect(list(calledNames(transcript))).toEqual(["read_file", "web_fetch"]);
    // The fold drops the `read_file` row: same length, same last row — only the epoch tells.
    compact(transcript, [user, { role: "assistant", content: "summary" }, { role: "user", content: "note" }, last]);
    expect(list(calledNames(transcript))).toEqual(["web_fetch"]);
  });

  it("regression: a row moved to a different index by a compaction is read where it now is", () => {
    const user: RunMessage = { role: "user", content: "go" };
    const first = assistant("read_file");
    const second = assistant("edit_file");
    const transcript: RunMessage[] = [user, first, second];
    expect(list(calledNames(transcript))).toEqual(["read_file", "edit_file"]);
    compact(transcript, [user, second, { role: "assistant", content: "summary" }, first, assistant("run_checks")]);
    expect(list(calledNames(transcript))).toEqual(["edit_file", "read_file", "run_checks"]);
  });

  it("regression: a transcript shorter than what was read, or another row where the reading stopped, is read again", () => {
    const transcript: RunMessage[] = [{ role: "user", content: "go" }, assistant("read_file"), assistant("web_fetch")];
    expect(list(calledNames(transcript))).toEqual(["read_file", "web_fetch"]);
    transcript.pop();
    expect(list(calledNames(transcript))).toEqual(["read_file"]);
    transcript[1] = assistant("run_checks");
    expect(list(calledNames(transcript))).toEqual(["run_checks"]);
  });

  for (const calls of [20, 200, 2000]) {
    it(`reads a constant number of rows per dispatched call as the transcript grows (${calls} calls)`, () => {
      const reads = { n: 0 };
      const transcript: RunMessage[] = [{ role: "user", content: "go" }];
      const ctx = { ...policyCtx(), messages: transcript };
      let oldReads = 0;
      let maxPerCall = 0;
      for (let done = 0; done < calls; done += 10) {
        transcript.push(counted(reads, ...Array.from({ length: 10 }, (_, i) => `tool_${(done + i) % 37}`)));
        for (let i = 0; i < 10; i++) {
          const before = reads.n;
          pinnedNames(ctx);
          maxPerCall = Math.max(maxPerCall, reads.n - before);
          oldReads += transcript.filter((row) => row.role === "assistant").length; // the old full walk read every row's calls
          transcript.push({ role: "tool", content: "ok", toolCallId: `t${done + i}` });
        }
      }
      // After: at most the one row appended since the last pass. Before: every assistant row, every call.
      expect(maxPerCall).toBeLessThanOrEqual(1);
      expect(reads.n).toBe(calls / 10);
      expect(oldReads).toBe(10 * ((calls / 10) * (calls / 10 + 1)) / 2);
    });
  }
});

describe("contract: a transcript row's tool calls are never edited once the row joined", () => {
  it("a run whose rows' toolCalls are frozen as they join completes, and every assistant row it kept is frozen", async () => {
    let turn = 0;
    const ports: RunPorts = {
      model: {
        complete: async () => (turn++ < 3
          ? { content: "", toolCalls: [{ id: `q${turn}`, name: "tool_search", arguments: `{"query":"open an incident ${turn}"}` }] }
          : { content: "done" }),
      },
      capabilities: { capabilities: new Set() },
      // Each row is frozen the moment it joins: an in-place edit of its calls anywhere in the kernel throws (ES modules are strict).
      store: { load: () => undefined, save: () => undefined, appended: (row: RunMessage) => { if (row.toolCalls) { row.toolCalls.forEach((call) => Object.freeze(call)); Object.freeze(row.toolCalls); } } },
      events: { emit: (_e: RunEvent) => undefined },
      human: { ask: async () => ({ kind: "paused" }) },
      context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
    };
    const result = await runAgent({ task: { prompt: "Find the incident tools", dispatch: { source: "chat" } }, policy: { ...TEST_POLICY }, ports });
    // An in-place edit of a frozen call would have thrown inside the run and failed it.
    expect(result.kind).not.toBe("failed");
    const rows = (result.state.messages ?? []) as RunMessage[];
    const withCalls = rows.filter((row) => row.toolCalls && row.toolCalls.length > 0);
    expect(withCalls.length).toBeGreaterThan(0);
    for (const row of withCalls) expect(Object.isFrozen(row.toolCalls)).toBe(true);
    expect(turn).toBeGreaterThanOrEqual(4);
  });
});

describe("selectionSignature / turnSelection", () => {
  const tools = schemas(["read_file", "edit_file"]);
  const base = () => ({ ...policyCtx({ messages: [assistant("read_file")] }), tools });

  it("is the same for the same inputs, differs for any text input the selection reads, and never collides across fields", () => {
    const ctx = base();
    const sig = selectionSignature(ctx, catalogRequest(ctx));
    expect(selectionSignature(ctx, catalogRequest(ctx))).toBe(sig);
    const pinned = base();
    pinned.state.loadedTools = ["web_fetch"];
    expect(selectionSignature(pinned, catalogRequest(pinned))).not.toBe(sig);
    expect(selectionSignature({ ...ctx, policy: { ...ctx.policy, role: "plan" } }, catalogRequest(ctx))).not.toBe(sig);
    expect(selectionSignature({ ...ctx, policy: { ...ctx.policy, levers: ["c3_task_state"] as never } }, catalogRequest(ctx))).not.toBe(sig);
    expect(selectionSignature({ ...ctx, task: { ...ctx.task, prompt: "other" } }, catalogRequest(ctx))).not.toBe(sig);
    // Length-prefixed: a pin that spells two pins is not the two pins.
    const one = { ...catalogRequest(ctx), pinned: ["a1:b"] };
    const two = { ...catalogRequest(ctx), pinned: ["a", "b"] };
    expect(selectionSignature(ctx, one)).not.toBe(selectionSignature(ctx, two));
  });

  it("selects once per turn while the inputs are unchanged, again on a new step or a changed input, every time for a closed catalog", () => {
    let runs = 0;
    const select = () => { runs += 1; return [...tools]; };
    const ctx = base();
    const first = turnSelection(ctx, tools, catalogRequest(ctx), select);
    const again = turnSelection(ctx, tools, catalogRequest(ctx), select);
    expect(runs).toBe(1);
    expect(again).toEqual(first);
    expect(again).not.toBe(first); // each caller its own array
    turnSelection({ ...ctx, step: ctx.step + 1 }, tools, catalogRequest(ctx), select);
    expect(runs).toBe(2);
    turnSelection({ ...ctx, step: ctx.step + 1 }, [...tools], catalogRequest(ctx), select); // another offered array
    expect(runs).toBe(3);
    const closed = { ...ctx, ports: { platform: { closed: true, schemas: () => tools } } as never };
    turnSelection(closed, tools, catalogRequest(closed), select);
    turnSelection(closed, tools, catalogRequest(closed), select);
    expect(runs).toBe(5);
  });
});
