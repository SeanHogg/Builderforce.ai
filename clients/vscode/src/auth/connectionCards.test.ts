import { describe, expect, it } from "vitest";
import { LOCAL_AGENT_CATALOG } from "@builderforce/local-agent-catalog";
import { LLM_PROVIDER_INFO } from "@builderforce/model-catalog";
import { API_KEY_RUNTIMES } from "@seanhogg/builderforce-local-inference";
import { connectionCards, keyRuntimeOf, workspaceProviderOf } from "./connectionCards";

const agents = LOCAL_AGENT_CATALOG.map(({ id, label }) => ({ id, label, available: false }));
const cards = connectionCards(() => false, agents);

describe("the providers of the Connections page", () => {
  it("regression: every account provider, key runtime and agent appears exactly once", () => {
    expect(new Set(cards.map((card) => card.id)).size).toBe(cards.length);
    const accounts = LLM_PROVIDER_INFO.filter((info) => info.credential === "api_key").map((info) => info.id as string);
    expect(cards.filter((card) => workspaceProviderOf(card.id)).map((card) => card.id).sort()).toEqual([...accounts].sort());
    expect(cards.flatMap((card) => keyRuntimeOf(card.id)?.id ?? []).sort()).toEqual(API_KEY_RUNTIMES.map((row) => row.id as string).sort());
    expect(cards.flatMap((card) => card.agent?.id ?? []).sort()).toEqual(agents.map((agent) => agent.id).sort());
  });

  it("puts the plans first, and every provider has somewhere to keep a key", () => {
    expect(cards.slice(0, 4).map((card) => card.id)).toEqual(["anthropic", "openai", "kimi", "xai"]);
    expect(cards.slice(4).every((card) => card.plan === null)).toBe(true);
    for (const card of cards) expect(card.keyTargets.length, card.id).toBeGreaterThan(0);
  });

  it("names a provider by its name, and answers nothing for one it does not know", () => {
    expect(cards.find((card) => card.id === "key-openrouter")).toMatchObject({ label: "OpenRouter", keyTargets: ["device"], hasKeyPage: true });
    for (const unknown of ["nope", undefined, 7]) expect([keyRuntimeOf(unknown), workspaceProviderOf(unknown)]).toEqual([undefined, undefined]);
  });
});
