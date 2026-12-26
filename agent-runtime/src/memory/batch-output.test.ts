import { describe, expect, it } from "vitest";
import { parseBatchOutputLines } from "./batch-output.js";

describe("parseBatchOutputLines", () => {
  it("parses one object per line, skipping blank lines and CRLF endings", () => {
    expect(parseBatchOutputLines<{ id: number }>('{"id":1}\r\n\n  {"id":2}  \n')).toEqual([
      { id: 1 },
      { id: 2 },
    ]);
  });

  it("returns no lines for blank output", () => {
    expect(parseBatchOutputLines("")).toEqual([]);
    expect(parseBatchOutputLines(" \n \n")).toEqual([]);
  });

  it("throws on a malformed line", () => {
    expect(() => parseBatchOutputLines('{"id":1}\nnot json')).toThrow();
  });
});
