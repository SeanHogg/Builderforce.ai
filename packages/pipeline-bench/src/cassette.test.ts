import { describe, expect, it } from "vitest";
import type { ModelRequest, ModelTransport } from "@builderforce/agent-run";
import { CassetteMissError, createBenchModel, requestHash, SUMMARY_STREAM_ROLE } from "./cassette.js";
import { memoryCassetteStore, type CassetteEntry } from "./cassetteStore.js";
import { BENCH_LANES, type BrainStreamOptions, type BrainStreamResult } from "./contract.js";

const entry = (turn: string, text: string, hashes: Record<string, string> = {}, lane = "main"): CassetteEntry => ({
  promptId: "p", lane, turn, requestHashes: hashes,
  response: { text, toolCalls: turn === "0" ? [{ id: "c1", name: "list_files", arguments: "{}" }] : [], finishReason: turn === "0" ? "tool_calls" : "stop", model: "m", usage: { inputTokens: 10, outputTokens: 2, cacheReadTokens: 4 } },
});

const request = (content: string): ModelRequest => ({ messages: [{ role: "user", content }] });

describe("requestHash", () => {
  it("is stable across key order and volatile ids", () => {
    const a = requestHash({ b: 1, a: "run 11111111-1111-1111-1111-111111111111" });
    const b = requestHash({ a: "run 22222222-2222-2222-2222-222222222222", b: 1 });
    expect(a).toBe(b);
  });

  it("changes when the wording changes", () => {
    expect(requestHash({ a: "x" })).not.toBe(requestHash({ a: "y" }));
  });
});

describe("createBenchModel — transport path", () => {
  it("replays by turn ordinal and reports drift against the surface's recorded hash", async () => {
    const recorded = requestHash(request("hi") as unknown as Record<string, unknown>);
    const store = memoryCassetteStore([entry("0", "", { cloud: recorded }), entry("1", "Hello! Done.", { cloud: "stale" })]);
    const model = createBenchModel({ mode: "replay", promptId: "p", surface: "cloud", store });
    const transport = model.decorateTransport();
    const first = await transport.complete(request("hi"));
    const second = await transport.complete(request("hi again"));
    expect(first.toolCalls?.[0]?.name).toBe("list_files");
    expect(second.content).toBe("Hello! Done.");
    expect(second.usage).toEqual({ inputTokens: 10, outputTokens: 2, cacheReadTokens: 4 });
    const drift = model.requests();
    expect(drift[0]?.recorded).toBe(drift[0]?.hash);
    expect(drift[1]?.recorded).toBe("stale");
  });

  it("throws a CassetteMissError for a turn the cassette does not hold", async () => {
    const model = createBenchModel({ mode: "replay", promptId: "p", surface: "cloud", store: memoryCassetteStore() });
    await expect(model.decorateTransport().complete(request("hi"))).rejects.toBeInstanceOf(CassetteMissError);
  });

  it("keys summaries apart so a compaction does not shift the turn ordinals", async () => {
    const store = memoryCassetteStore([entry("0", "a"), entry("0", "summary", {}, "summary"), entry("1", "b")]);
    const transport = createBenchModel({ mode: "replay", promptId: "p", surface: "cloud", store }).decorateTransport();
    await transport.complete(request("1"));
    expect((await transport.summarize!(request("s"))).content).toBe("summary");
    expect((await transport.complete(request("2"))).content).toBe("b");
  });

  it("records the live answer with the pinned, strict model and the surface's hash", async () => {
    const store = memoryCassetteStore();
    const seen: ModelRequest[] = [];
    const inner: ModelTransport = { complete: async (r) => { seen.push(r); return { content: "live", model: "pinned" }; } };
    const model = createBenchModel({ mode: "record", promptId: "p", surface: "vscode", store, pin: "pinned" });
    const out = await model.decorateTransport(inner).complete(request("hi"));
    expect(out.content).toBe("live");
    expect(seen[0]).toMatchObject({ model: "pinned", strict: true });
    const written = store.entries()[0]!;
    expect(written.turn).toBe("0");
    expect(written.response.text).toBe("live");
    expect(Object.keys(written.requestHashes)).toEqual(["vscode"]);
  });

  it("in record mode replays a turn already recorded and adds this surface's hash", async () => {
    const store = memoryCassetteStore([entry("0", "first", { vscode: "h" })]);
    const inner: ModelTransport = { complete: async () => { throw new Error("must not be called"); } };
    await createBenchModel({ mode: "record", promptId: "p", surface: "cloud", store }).decorateTransport(inner).complete(request("hi"));
    expect(Object.keys(store.entries()[0]!.requestHashes).sort()).toEqual(["cloud", "vscode"]);
  });

  it("live mode never reads or writes the cassette", async () => {
    const store = memoryCassetteStore([entry("0", "recorded")]);
    const inner: ModelTransport = { complete: async () => ({ content: "real" }) };
    const out = await createBenchModel({ mode: "live", promptId: "p", surface: "cloud", store }).decorateTransport(inner).complete(request("hi"));
    expect(out.content).toBe("real");
    expect(store.entries()).toHaveLength(1);
  });

  it("regression: with no inner, record/live answers from the real model; replay never builds it", async () => {
    let built = 0;
    const realModel = (): ModelTransport => { built += 1; return { complete: async () => ({ content: "gateway" }) }; };
    const store = memoryCassetteStore([entry("0", "recorded")]);
    const replay = createBenchModel({ mode: "replay", promptId: "p", surface: "cloud", store, realModel });
    expect((await replay.decorateTransport().complete(request("hi"))).content).toBe("recorded");
    expect(built).toBe(0);
    const live = createBenchModel({ mode: "live", promptId: "p", surface: "cloud", store: memoryCassetteStore(), realModel });
    expect((await live.decorateTransport().complete(request("hi"))).content).toBe("gateway");
    expect((await live.decorateStream()({})).text).toBe("gateway");
    expect(built).toBe(1);
  });

  it("regression: the default real model needs BF_EDITOR_KEY and its error never carries a key", async () => {
    const saved = process.env.BF_EDITOR_KEY;
    delete process.env.BF_EDITOR_KEY;
    try {
      const model = createBenchModel({ mode: "live", promptId: "p", surface: "cloud", store: memoryCassetteStore() });
      await expect(model.decorateTransport().complete(request("hi"))).rejects.toThrow(/BF_EDITOR_KEY/);
    } finally {
      if (saved !== undefined) process.env.BF_EDITOR_KEY = saved;
    }
  });
});

describe("createBenchModel — lanes", () => {
  it("regression: each lane counts its own ordinals and keys the cassette <prompt>/<lane>/<ordinal>", async () => {
    const store = memoryCassetteStore([entry("0", "main-0"), entry("1", "main-1"), entry("0", "child-0", {}, "child:0")]);
    const model = createBenchModel({ mode: "replay", promptId: "p", surface: "cloud", store });
    const main = model.decorateTransport();
    expect((await main.complete(request("a"))).content).toBe("main-0");
    const child = model.forLane(BENCH_LANES.child(0));
    expect(child.lane).toBe("child:0");
    expect((await child.decorateTransport().complete(request("c"))).content).toBe("child-0");
    expect((await main.complete(request("b"))).content).toBe("main-1");
    expect(model.requests().map((r) => r.turn)).toEqual(["main/0", "child:0/0", "main/1"]);
  });

  it("regression: a Brain stream summary (the utility role) answers on the summary lane, like the transport's summarize", async () => {
    const store = memoryCassetteStore([entry("0", "turn"), entry("0", "note", {}, "summary"), entry("1", "turn-2")]);
    const model = createBenchModel({ mode: "replay", promptId: "p", surface: "vscode", store });
    const stream = model.decorateStream<BrainStreamOptions & { role?: string }>();
    expect((await stream({})).text).toBe("turn");
    expect((await stream({ role: SUMMARY_STREAM_ROLE })).text).toBe("note");
    expect((await stream({})).text).toBe("turn-2");
    expect(model.requests().map((r) => r.turn)).toEqual(["main/0", "summary/0", "main/1"]);
  });

  it("records each lane under its own key", async () => {
    const store = memoryCassetteStore();
    const inner: ModelTransport = { complete: async () => ({ content: "x", model: "m" }) };
    const model = createBenchModel({ mode: "record", promptId: "p", surface: "cloud", store, pin: "m" });
    await model.decorateTransport(inner).complete(request("a"));
    await model.forLane("child:1").decorateTransport(inner).complete(request("b"));
    expect(store.entries().map((e) => `${e.lane}/${e.turn}`)).toEqual(["main/0", "child:1/0"]);
  });
});

describe("requestHash — the model pin is masked", () => {
  it("regression: record (pinned, strict) and replay (unpinned) hash the same request alike", async () => {
    const store = memoryCassetteStore();
    const inner: ModelTransport = { complete: async () => ({ content: "x", model: "pinned-model" }) };
    const recorder = createBenchModel({ mode: "record", promptId: "p", surface: "cloud", store, pin: "pinned-model" });
    await recorder.decorateTransport(inner).complete({ ...request("hi"), model: "auto" });
    const replayer = createBenchModel({ mode: "replay", promptId: "p", surface: "cloud", store });
    await replayer.decorateTransport().complete({ ...request("hi"), model: "auto" });
    const drift = replayer.requests()[0]!;
    expect(drift.recorded).toBe(drift.hash);
  });

  it("still sees a real change beside the pin", () => {
    expect(requestHash({ model: "a", strict: true, messages: ["x"] })).toBe(requestHash({ model: "b", messages: ["x"] }));
    expect(requestHash({ model: "a", messages: ["x"] })).not.toBe(requestHash({ model: "a", messages: ["y"] }));
  });
});

describe("createBenchModel — Brain stream path", () => {
  it("streams the recorded text in chunks and returns the Brain result shape", async () => {
    const text = "x".repeat(60);
    const store = memoryCassetteStore([entry("0", text)]);
    const stream = createBenchModel({ mode: "replay", promptId: "p", surface: "vscode", store }).decorateStream<BrainStreamOptions & { messages: unknown[] }>();
    const deltas: string[] = [];
    let done: string | null | undefined;
    const result = await stream({ messages: [] }, { onTextDelta: (d) => deltas.push(d), onDone: (r) => { done = r; } });
    expect(deltas.length).toBeGreaterThan(1);
    expect(deltas.join("")).toBe(text);
    expect(done).toBe("tool_calls");
    expect(result.toolCalls).toEqual([{ id: "c1", name: "list_files", args: "{}" }]);
    expect(result.usage).toEqual({ prompt: 10, completion: 2, cacheRead: 4 });
  });

  it("shares one cassette with the transport path: the same (prompt, turn) answers both", async () => {
    const store = memoryCassetteStore([entry("0", "same")]);
    const viaStream = await createBenchModel({ mode: "replay", promptId: "p", surface: "vscode", store }).decorateStream()({});
    const viaTransport = await createBenchModel({ mode: "replay", promptId: "p", surface: "cloud", store }).decorateTransport().complete(request("x"));
    expect(viaStream.text).toBe(viaTransport.content);
  });

  it("honours an abort between chunks", async () => {
    const store = memoryCassetteStore([entry("0", "y".repeat(100))]);
    const controller = new AbortController();
    const stream = createBenchModel({ mode: "replay", promptId: "p", surface: "vscode", store }).decorateStream();
    await expect(stream({ signal: controller.signal }, { onTextDelta: () => controller.abort() })).rejects.toThrow(/Abort/);
  });

  it("pins the live stream to the recorded model, strictly", async () => {
    const seen: BrainStreamOptions[] = [];
    const inner = async (opts: BrainStreamOptions): Promise<BrainStreamResult> => { seen.push(opts); return { text: "ok", toolCalls: [], finishReason: "stop", resolvedModel: "m1" }; };
    const store = memoryCassetteStore();
    await createBenchModel({ mode: "record", promptId: "p", surface: "vscode", store, pin: "m1" }).decorateStream(inner)({ model: "auto" });
    expect(seen[0]).toMatchObject({ model: "m1", modelStrict: true });
    expect(store.entries()[0]!.response.text).toBe("ok");
  });
});
