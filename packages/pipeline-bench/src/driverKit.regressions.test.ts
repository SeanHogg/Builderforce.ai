/** The driver kit's clock, first-token, refusal, turn and shared-helper rules (pipeline-bench §4, D6). */
import { describe, expect, it } from "vitest";
import { toRunRow, type ModelTransport } from "@builderforce/agent-run";
import {
  benchMemoryRecall, benchRecorder, captureAnswer, nextBenchKey, runBenchDriver,
} from "./driverKit.js";
import { createBenchModel } from "./cassette.js";
import { memoryCassetteStore } from "./cassetteStore.js";
import { recordingFault } from "./cli.js";
import { errorNameOf, messageOf } from "./errors.js";
import { scriptedBenchModel } from "./scriptedBenchModel.js";
import type { BenchPrompt } from "./contract.js";

const PROMPT: BenchPrompt = { id: "read-only", prompt: "List the files, then say hello.", fixture: "basic", surfaces: "all", accept: {}, expect: {} };
type AnyStream = (o: unknown, h?: unknown) => Promise<unknown>;

describe("the bench clock", () => {
  it("regression: the span read-back is never timed: the clock stops when the run ends", async () => {
    let clock = 0;
    const run = await runBenchDriver("test", PROMPT, new AbortController().signal, () => ({
      run: async () => { clock += 10; return { outcomeText: "" }; },
      stop: () => undefined,
      readSpans: () => { clock += 5000; },
    }), { now: () => clock });
    expect(run.endToEndMs).toBe(10);
  });

  it("regression: prepare is handed the prompt and the fixture copy, and its seeding is off the clock", async () => {
    let clock = 0;
    let seen: { id?: string; root?: string } = {};
    const run = await runBenchDriver<string>("test", PROMPT, new AbortController().signal, ({ prepared }) => {
      expect(prepared).toBe("seeded");
      return { run: async () => { clock += 3; return { outcomeText: "" }; }, stop: () => undefined };
    }, {
      workdir: true,
      prepare: async ({ prompt, workdir }) => { seen = { id: prompt.id, ...(workdir ? { root: workdir.root } : {}) }; clock += 1000; return "seeded"; },
      now: () => clock,
    });
    expect(seen.id).toBe("read-only");
    expect(seen.root).toBeDefined();
    expect(run.endToEndMs).toBe(3);
  });

  it("regression: a verify that cannot run is reported beside the run's error, never thrown out of the driver", async () => {
    const run = await runBenchDriver("test", { ...PROMPT, accept: { verify: "python verify.py" } }, new AbortController().signal, () => ({
      run: async () => ({ outcomeText: "ok" }), stop: () => undefined,
    }), { workdir: true });
    expect(run.error).toMatch(/not a node script/);
    expect(run.verified).toBeUndefined();
  });
});

describe("the first visible token", () => {
  it("regression: the stream path stamps the first non-empty delta, as `stream`", async () => {
    const recorder = benchRecorder("test", PROMPT);
    const stream = recorder.brainStream<AnyStream>(scriptedBenchModel([{ content: "hi" }]));
    await stream({}, { onTextDelta: () => undefined });
    expect(recorder.finish({ outcomeText: "" }).firstTokenSource).toBe("stream");
  });

  it("regression: the transport path, and a stream that streamed no delta, stamp the end of the first completion with text, as `completion`", async () => {
    const transported = benchRecorder("test", PROMPT);
    await transported.transport(scriptedBenchModel([{ content: "hi" }]).decorateTransport()).complete({ messages: [] });
    expect(transported.finish({ outcomeText: "" }).firstTokenSource).toBe("completion");
    const unstreamed = benchRecorder("test", PROMPT);
    await unstreamed.brainStream<AnyStream>(scriptedBenchModel([{ content: "hi" }]))({});
    expect(unstreamed.finish({ outcomeText: "" }).firstTokenSource).toBe("completion");
  });

  it("an empty completion stamps no first token", async () => {
    const recorder = benchRecorder("test", PROMPT);
    await recorder.transport(scriptedBenchModel([{ content: "  " }]).decorateTransport()).complete({ messages: [] });
    const run = recorder.finish({ outcomeText: "" });
    expect(run.firstTokenMs).toBeUndefined();
    expect(run.firstTokenSource).toBeUndefined();
  });
});

describe("model turns", () => {
  it("regression: a model call that throws is still a turn, with its error and its model time, and the throw reaches the surface", async () => {
    let clock = 0;
    const recorder = benchRecorder("test", PROMPT, () => clock);
    const failing: ModelTransport = { complete: async () => { clock += 7; throw new Error("aborted"); } };
    await expect(recorder.transport(failing).complete({ messages: [], role: "code" })).rejects.toThrow("aborted");
    const stream = recorder.stream((async () => { clock += 4; throw new Error("stream down"); }) as AnyStream);
    await expect(stream({ role: "plan" })).rejects.toThrow("stream down");
    const run = recorder.finish({ outcomeText: "" });
    expect(run.modelTurns).toEqual({ code: 1, plan: 1 });
    expect(run.turns).toEqual([{ role: "code", ms: 7, error: "aborted" }, { role: "plan", ms: 4, error: "stream down" }]);
    expect(run.modelMs).toBe(11);
  });

  it("regression: a turn whose request names no role is counted under the ONE default, `chat`, on both paths", async () => {
    const recorder = benchRecorder("test", PROMPT);
    await recorder.transport(scriptedBenchModel().decorateTransport()).complete({ messages: [] });
    await recorder.brainStream<AnyStream>(scriptedBenchModel())({});
    expect(recorder.finish({ outcomeText: "" }).modelTurns).toEqual({ chat: 2 });
  });

  it("regression: a transport's summarize is a turn of the summary role, timed with its usage, and stamps no first token", async () => {
    let clock = 0;
    const recorder = benchRecorder("test", PROMPT, () => clock);
    const inner: ModelTransport = {
      complete: async () => ({ content: "" }),
      summarize: async () => { clock += 5; return { content: "the summary", usage: { inputTokens: 40, outputTokens: 8 } }; },
    };
    expect((await recorder.transport(inner).summarize!({ messages: [] })).content).toBe("the summary");
    const run = recorder.finish({ outcomeText: "" });
    expect(run.modelTurns).toEqual({ utility: 1 });
    expect(run.turns).toEqual([{ role: "utility", ms: 5, promptTokens: 40, outputTokens: 8 }]);
    expect(run.firstTokenSource).toBeUndefined();
    expect(recorder.transport({ complete: inner.complete }).summarize).toBeUndefined();
  });

  it("regression: a summarize that breaks the recording's pin, swallowed by the surface, is still a fault of the recording", async () => {
    const recorder = benchRecorder("cloud", PROMPT);
    const model = createBenchModel({ mode: "record", promptId: PROMPT.id, surface: "cloud", store: memoryCassetteStore(), pin: "pinned-a" });
    const inner: ModelTransport = { complete: async () => ({ content: "", model: "pinned-a" }), summarize: async () => ({ content: "note", model: "swapped-b" }) };
    // The surface swallows the failed compaction and its run ends ok.
    await recorder.transport(model.decorateTransport(inner)).summarize!({ messages: [] }).catch(() => undefined);
    const run = recorder.finish({ outcomeText: "done" });
    expect(run.error).toBeUndefined();
    expect(run.turns).toEqual([expect.objectContaining({ role: "utility", error: expect.stringMatching(/pinned to 'pinned-a'.*'swapped-b'/) })]);
    expect(recordingFault({ run, drift: [] }, PROMPT)).toMatch(/pinned to 'pinned-a'.*'swapped-b'/);
  });

  it("regression: a turn's error keeps the thrown value's own name (an abort's AbortError), and none for a plain Error", async () => {
    const recorder = benchRecorder("test", PROMPT);
    const aborting: ModelTransport = { complete: async () => { throw new DOMException("The user aborted a request.", "AbortError"); } };
    await expect(recorder.transport(aborting).complete({ messages: [] })).rejects.toThrow();
    await expect(recorder.transport({ complete: async () => { throw new Error("boom"); } }).complete({ messages: [] })).rejects.toThrow("boom");
    const [abort, plain] = recorder.finish({ outcomeText: "" }).turns ?? [];
    expect(abort).toMatchObject({ error: "The user aborted a request.", errorName: "AbortError" });
    expect(plain).not.toHaveProperty("errorName");
  });
});

describe("persisted calls", () => {
  it("regression: a call read back with its persisted verdict keeps that verdict, and only its own", () => {
    const recorder = benchRecorder("test", PROMPT);
    recorder.tool("run_command", true);
    recorder.tool("write_file");
    expect(recorder.finish({ outcomeText: "" }).toolCalls).toEqual([
      { ordinal: 0, name: "run_command", blocked: true },
      { ordinal: 1, name: "write_file" },
    ]);
  });
});

describe("the kit's shared helpers", () => {
  it("regression: captureAnswer keeps the last assistant text of the chats it accepts and hands every row on", async () => {
    const saved: Array<[number, number]> = [];
    const port = { sendMessages: async (chatId: number, rows: Array<{ role: string; content: string }>) => { saved.push([chatId, rows.length]); return rows; } };
    const { persistence, answer } = captureAnswer(port, (chatId) => chatId === 1);
    await persistence.sendMessages(1, [{ role: "user", content: "q" }, { role: "assistant", content: "first" }]);
    await persistence.sendMessages(2, [{ role: "assistant", content: "a sub-agent's" }]);
    await persistence.sendMessages(1, [{ role: "assistant", content: "" }]);
    expect(answer()).toBe("first");
    expect(saved).toEqual([[1, 2], [2, 1], [1, 1]]);
    const all = captureAnswer(port);
    await all.persistence.sendMessages(9, [{ role: "assistant", content: "any" }]);
    expect(all.answer()).toBe("any");
  });

  it("regression: nextBenchKey never repeats and stays below every real id", () => {
    const a = nextBenchKey();
    const b = nextBenchKey();
    expect(a).toBeLessThan(0);
    expect(b).not.toBe(a);
  });

  it("regression: every surface reads a content-less assistant row through toRunRow as empty text", () => {
    const calls = [{ id: "c1", type: "function", function: { name: "list_files", arguments: "{}" } }];
    expect(toRunRow({ role: "assistant", content: null, tool_calls: calls })).toEqual({ role: "assistant", content: "", toolCalls: [{ id: "c1", name: "list_files", arguments: "{}" }] });
    expect(toRunRow({ role: "assistant" }).content).toBe("");
    expect(toRunRow({ role: "user", content: "hi" })).toEqual({ role: "user", content: "hi" });
  });

  it("regression: benchMemoryRecall recalls every seeded fact as a seeded project memory, and binds nothing without memory", async () => {
    expect(benchMemoryRecall(PROMPT)).toBeUndefined();
    const memory = benchMemoryRecall({ memory: [{ key: "decision.branch", text: "The release branch is release/next." }] });
    const recalled = await memory!.recall("What did we decide about the release branch?");
    expect(recalled).toMatchObject({ seeded: true, mode: "connected", items: [{ text: "The release branch is release/next." }] });
    expect(await memory!.recall("  ")).toBeNull();
  });

  it("messageOf reads an Error's message and any other thrown value as text", () => {
    expect(messageOf(new Error("boom"))).toBe("boom");
    expect(messageOf(42)).toBe("42");
  });

  it("errorNameOf reads a thrown value's own name, and none for a plain Error or a value with no name", () => {
    expect(errorNameOf(new DOMException("Aborted", "AbortError"))).toBe("AbortError");
    expect(errorNameOf(Object.assign(new Error("x"), { name: "CassetteMissError" }))).toBe("CassetteMissError");
    expect(errorNameOf(new Error("boom"))).toBeUndefined();
    expect(errorNameOf("text")).toBeUndefined();
    expect(errorNameOf(undefined)).toBeUndefined();
    expect(errorNameOf(null)).toBeUndefined();
  });
});
