import { describe, expect, it, vi } from "vitest";
import type { OwnModelSpan } from "@builderforce/model-artifact";
import { formatLocalModelRef, localCatalogModel, tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import { withTenantDecodeSpans, type ChatEngine } from "./tenantServeSpans";

const TRACE = "c".repeat(32);
const ROWS = tenantCatalogRows([{ id: "art1", format: "gguf", files: [{ path: "model.gguf", bytes: 4_096 }], traceId: TRACE }]);
const TENANT_MODEL = ROWS[0]!.model;

function chunks(texts: string[], usage?: number): unknown[] {
  return [
    ...texts.map((content) => ({ choices: [{ delta: { content } }] })),
    ...(usage !== undefined ? [{ choices: [], usage: { completion_tokens: usage } }] : []),
  ];
}

function fakeEngine(stream: unknown[] | Error, midError?: Error): ChatEngine & { calls: number } {
  const engine = {
    calls: 0,
    async chatCompletions() {
      engine.calls++;
      if (stream instanceof Error) throw stream;
      return (async function* () {
        for (const c of stream) yield c;
        if (midError) throw midError;
      })();
    },
  };
  return engine;
}

function harness<T extends ChatEngine>(engine: T) {
  const spans: OwnModelSpan[] = [];
  let t = 0;
  const wrapped = withTenantDecodeSpans(engine, {
    rowOf: (ref) => localCatalogModel(ref) ?? ROWS.find((r) => r.ref === ref),
    ref: (model) => formatLocalModelRef("bfi", model),
    post: (span) => spans.push(span),
    clock: () => (t += 100),
    mintTrace: () => "d".repeat(32),
  });
  return { wrapped, spans };
}

async function drain(stream: AsyncIterable<unknown>): Promise<unknown[]> {
  const out: unknown[] = [];
  for await (const c of stream) out.push(c);
  return out;
}

describe("withTenantDecodeSpans — the own_model.serve span of a tenant model's first decode", () => {
  it("regression: the first decode of a tenant model emits ONE serve span with firstTokenMs and decodeTokensPerSec", async () => {
    const { wrapped, spans } = harness(fakeEngine(chunks(["a", "b", "c"], 6)));
    const out = await drain(await wrapped.chatCompletions({ model: TENANT_MODEL }));
    expect(out).toHaveLength(4);
    expect(spans).toHaveLength(1);
    const span = spans[0]!;
    expect(span.kind).toBe("own_model.serve");
    expect(span.traceId).toBe(TRACE);
    expect(span.error).toBeUndefined();
    expect(span.attributes).toMatchObject({ engine: "bfi", host: "vsix", residentBytes: 4_096, cacheHit: false });
    expect(span.attributes.firstTokenMs).toBeGreaterThan(0);
    expect(span.attributes.decodeTokensPerSec).toBeGreaterThan(0);
    expect(span.attributes.loadMs).toBeGreaterThan(0);
    expect(String(span.attributes.missingMetrics ?? "")).not.toContain("firstTokenMs");
    expect(String(span.attributes.missingMetrics ?? "")).not.toContain("decodeTokensPerSec");
    expect(span.outputTokens).toBe(6);
  });

  it("counts content chunks when the engine reports no usage", async () => {
    const { wrapped, spans } = harness(fakeEngine(chunks(["a", "b"])));
    await drain(await wrapped.chatCompletions({ model: TENANT_MODEL }));
    expect(spans[0]!.attributes.decodeTokensPerSec).toBeGreaterThan(0);
  });

  it("emits the span once per model: a second decode is not spanned", async () => {
    const engine = fakeEngine(chunks(["a"]));
    const { wrapped, spans } = harness(engine);
    await drain(await wrapped.chatCompletions({ model: TENANT_MODEL }));
    await drain(await wrapped.chatCompletions({ model: TENANT_MODEL }));
    expect(engine.calls).toBe(2);
    expect(spans).toHaveLength(1);
  });

  it("regression: a catalog row passes straight through with no span", async () => {
    const engine = fakeEngine(chunks(["a"]));
    const { wrapped, spans } = harness(engine);
    await drain(await wrapped.chatCompletions({ model: "bonsai-1.7b-q1_0" }));
    expect(engine.calls).toBe(1);
    expect(spans).toHaveLength(0);
  });

  it("a load failure still emits the span, with the error, and rethrows", async () => {
    const { wrapped, spans } = harness(fakeEngine(new Error("model_not_downloaded")));
    await expect(wrapped.chatCompletions({ model: TENANT_MODEL })).rejects.toThrow("model_not_downloaded");
    expect(spans).toHaveLength(1);
    expect(spans[0]!.error).toBe("model_not_downloaded");
    expect(String(spans[0]!.attributes.missingMetrics)).toContain("firstTokenMs");
    expect(String(spans[0]!.attributes.missingMetrics)).toContain("decodeTokensPerSec");
  });

  it("a failure mid-stream still emits the span with what was measured", async () => {
    const { wrapped, spans } = harness(fakeEngine(chunks(["a"]), new Error("engine trapped")));
    await expect(drain(await wrapped.chatCompletions({ model: TENANT_MODEL }))).rejects.toThrow("engine trapped");
    expect(spans).toHaveLength(1);
    expect(spans[0]!.error).toBe("engine trapped");
    expect(spans[0]!.attributes.firstTokenMs).toBeGreaterThan(0);
  });

  it("keeps the engine's other members", () => {
    const engine = { ...fakeEngine(chunks([])), runtime: "bfi" as const };
    const { wrapped } = harness(engine);
    expect(wrapped.runtime).toBe("bfi");
  });
});
