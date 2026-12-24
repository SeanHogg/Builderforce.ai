import { describe, expect, it } from "vitest";
import { teachDatasetRows } from "./teachDatasetRows";

const items = [
  { id: "sk-1", name: "File an expense", program: "Excel" },
  { id: "ep-2", name: "", program: "Outlook" },
];

describe("teachDatasetRows", () => {
  it("frames each procedure as a row: name, program, procedure text, grouped by recording", () => {
    const rows = teachDatasetRows([{ id: "sk-1", text: "  1. Open the sheet\n2. Type the amount  " }], items);
    expect(rows).toEqual([{ instruction: "File an expense", input: "Excel", output: "1. Open the sheet\n2. Type the amount", group: "sk-1" }]);
  });

  it("falls back to the program when the recording has no name", () => {
    expect(teachDatasetRows([{ id: "ep-2", text: "Reply to the thread" }], items)[0]?.instruction).toBe("Outlook");
  });

  it("drops documents with no text or no source item", () => {
    expect(teachDatasetRows([{ id: "sk-1", text: "   " }, { id: "missing", text: "x" }], items)).toEqual([]);
  });

  it("regression: Teach recordings feed the dataset pipeline as rows instead of training a configured model file", () => {
    const rows = teachDatasetRows([{ id: "sk-1", text: "a" }, { id: "ep-2", text: "b" }], items);
    expect(rows.map((r) => r.group)).toEqual(["sk-1", "ep-2"]);
    expect(rows.every((r) => r.instruction.length > 0 && r.output.length > 0)).toBe(true);
  });
});
