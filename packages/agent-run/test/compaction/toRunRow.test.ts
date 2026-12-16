/**
 * `toRunRow` — the ONE reader of an OpenAI-shaped transcript row (compaction's packer rows, the cloud's model seam, the browser
 * worker's chat rows).
 */
import { describe, expect, it } from "vitest";
import { toRunRow } from "../../src/index.js";

describe("toRunRow", () => {
  it("regression: an assistant row with no content (it only calls tools) reads as empty text, not the JSON of an empty string", () => {
    const row = toRunRow({ role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "list_files", arguments: "{}" } }] });
    expect(row).toEqual({ role: "assistant", content: "", toolCalls: [{ id: "c1", name: "list_files", arguments: "{}" }] });
    expect(toRunRow({ role: "assistant" }).content).toBe("");
  });

  it("keeps a text row's content, a tool row's call id, and serialises structured content", () => {
    expect(toRunRow({ role: "user", content: "hi" })).toEqual({ role: "user", content: "hi" });
    expect(toRunRow({ role: "tool", content: "ok", tool_call_id: "c1" })).toEqual({ role: "tool", content: "ok", toolCallId: "c1" });
    expect(toRunRow({ role: "user", content: [{ type: "text", text: "a" }] }).content).toBe('[{"type":"text","text":"a"}]');
  });
});
