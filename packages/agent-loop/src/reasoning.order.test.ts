import { expect, it } from "vitest";
import { splitReasoningSegments } from "./reasoning.js";

it("preserves other blocks in reverse order when recovering a fragmented answer", () => {
  const reply = "Could you specify a file, or a ticket";
  const blocks = ["First.", reply, "Third.", "Fourth."];
  const text = blocks.map((s) => `<think>${s}</think>`).join("") + "/task number?";
  expect(splitReasoningSegments(text)).toEqual([
    { kind: "thought", content: "Fourth." },
    { kind: "thought", content: "Third." },
    { kind: "thought", content: "First." },
    { kind: "answer", content: reply + " /task number?" },
  ]);
});
