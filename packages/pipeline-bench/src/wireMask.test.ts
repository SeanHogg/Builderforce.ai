import { describe, expect, it } from "vitest";
import { copyWire, normalise, normaliser } from "./wireMask.js";

describe("copyWire", () => {
  it("drops the live handles and deep-copies the rest", () => {
    const messages = [{ role: "user", content: "hi" }];
    const copy = copyWire<{ messages: typeof messages }>({ messages, signal: new AbortController().signal, transport: {} });
    messages.push({ role: "assistant", content: "later" });
    expect(copy).toEqual({ messages: [{ role: "user", content: "hi" }] });
  });
});

describe("normalise", () => {
  it("numbers distinct ids by first appearance", () => {
    const a = "11111111-1111-1111-1111-111111111111";
    const b = "22222222-2222-2222-2222-222222222222";
    expect(normalise({ x: a, y: b, z: a })).toEqual({ x: "<id:1>", y: "<id:2>", z: "<id:1>" });
  });

  it("masks instants and durations by key, and ISO instants and epoch run clocks in text", () => {
    expect(normalise({ ts: 5, at: "x", durationMs: 12, note: "now 2026-12-15T10:00:00Z", run: "ide:7:1765792800000" }))
      .toEqual({ ts: 5, at: "<iso>", durationMs: "<ms>", note: "now <iso>", run: "ide:7:<epoch>" });
  });

  it("keeps wording, order and counts", () => {
    expect(normalise({ list: [3, 1, 2], text: "List the files" })).toEqual({ list: [3, 1, 2], text: "List the files" });
  });

  it("gives each normaliser its own numbering", () => {
    const id = "33333333-3333-3333-3333-333333333333";
    const first = normaliser();
    first("44444444-4444-4444-4444-444444444444");
    expect(first(id)).toBe("<id:2>");
    expect(normaliser()(id)).toBe("<id:1>");
  });
});
