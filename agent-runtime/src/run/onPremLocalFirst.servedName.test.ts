/**
 * `bfi serve` knows a tenant artifact only as `tenant/<id>` (its `manifest.rs`), while the platform's refs spell it
 * `tenant-<id>`: asked by the ref's spelling it answers "no such model", and every such run fell over to the gateway.
 */
import { describe, expect, it } from "vitest";
import type { ModelRequest, ModelTransport } from "@builderforce/agent-run";
import type { OwnModelSpan } from "@builderforce/model-artifact";
import { onPremLocalFirstTransport } from "./onPremLocalFirst.js";

/** `bfi serve` holding one tenant artifact: it knows the served name alone and answers with it. */
function bfiServe(asked: string[]): ModelTransport {
  return {
    complete: async ({ model }: ModelRequest) => {
      asked.push(model!);
      if (model !== "tenant/art1") throw new Error(`model '${model}' not found`);
      return { content: "local", model, usage: { inputTokens: 1, outputTokens: 1 } };
    },
  };
}

function run() {
  const asked: string[] = [];
  const spans: OwnModelSpan[] = [];
  const rowsAsked: string[] = [];
  const t = onPremLocalFirstTransport({
    gateway: { complete: async () => ({ content: "cloud" }) }, local: () => bfiServe(asked),
    endpoint: async () => ({ baseUrl: "http://127.0.0.1:1", token: "t" }), postSpan: (span) => spans.push(span), spanned: new Set(), workspace: () => ({ tenantId: 7 }),
    tenantRow: (model) => { rowsAsked.push(model); return { source: { kind: "tenant", artifactId: "art1", files: [], tenantId: 7 } }; },
  });
  return { asked, spans, rowsAsked, ask: (model: string) => t.complete({ messages: [{ role: "user", content: "hi" }], model }) };
}

describe("a tenant model on the machine's bfi serve", () => {
  it.each(["local/bfi/tenant-art1", "local/bfi-serve/tenant-art1", "local/bfi-serve/tenant/art1"])("regression: %s is asked for by its served name, and reported by its ref", async (ref) => {
    const { asked, spans, rowsAsked, ask } = run();
    // The engine's bare `tenant/art1` says neither where it ran nor, to a screen, that it is a tenant's model.
    expect(await ask(ref)).toMatchObject({ content: "local", model: ref });
    expect(asked).toEqual(["tenant/art1"]);
    expect(spans.map((span) => span.model)).toEqual([ref]);
    // The store's rows are looked up by the one id they are listed under.
    expect(new Set(rowsAsked)).toEqual(new Set(["tenant-art1"]));
  });
});
