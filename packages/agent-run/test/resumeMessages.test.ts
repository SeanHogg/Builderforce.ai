import { expect, it } from "vitest";
import { asMessages } from "../src/runState.js";

it("regression: checkpoints preserve the task and personal steers without promoting host context or nudges", () => {
  const rows = [
    { role: "user", content: "workspace summary", custom: true },
    { role: "user", content: "original task", task: true },
    { role: "user", content: "agent nudge" },
    { role: "user", content: "change of direction", person: true },
  ];
  expect(asMessages(JSON.parse(JSON.stringify(rows)))).toEqual(rows);
  expect(asMessages([{ role: "user", content: "unmarked", person: "false" }]))
    .toEqual([{ role: "user", content: "unmarked" }]);
});
