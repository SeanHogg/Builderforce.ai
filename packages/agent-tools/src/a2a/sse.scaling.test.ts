import { afterEach, describe, expect, it } from "vitest";
import { createSseFrameParser, type SseFrame } from "./sse.js";

const indexOf = String.prototype.indexOf;
afterEach(() => { String.prototype.indexOf = indexOf; });

/** Characters examined by `indexOf`, the parser's only search for a line ending. */
function charactersSearched(run: () => void): number {
  let searched = 0;
  String.prototype.indexOf = function (this: string, needle: string, from = 0) {
    const at = indexOf.call(this, needle, from);
    if (needle === "\n" || needle === "\r") searched += (at === -1 ? this.length : at + 1) - from;
    return at;
  };
  try { run(); } finally { String.prototype.indexOf = indexOf; }
  return searched;
}

const parse = (chunks: readonly string[]): SseFrame[] => {
  const parser = createSseFrameParser();
  return [...chunks.flatMap((chunk) => parser.push(chunk)), ...parser.end()];
};

describe("createSseFrameParser cost", () => {
  it("regression: many frames in one chunk are searched once, not once per line", () => {
    const cost = [100, 1_000, 10_000].map((n) => charactersSearched(() => parse(["data: {}\n\n".repeat(n)])) / n);
    expect(cost[1]! / cost[0]!).toBeCloseTo(1, 1);
    expect(cost[2]! / cost[0]!).toBeCloseTo(1, 1);
  });

  it("regression: one frame split over n chunks is searched once, not once per chunk", () => {
    const cost = [100, 1_000, 10_000].map((n) =>
      charactersSearched(() => parse(["data: ", ...Array.from({ length: n }, () => "0123456789"), "\n\n"])) / n);
    expect(cost[1]! / cost[0]!).toBeCloseTo(1, 1);
    expect(cost[2]! / cost[0]!).toBeCloseTo(1, 1);
  });

  it("regression: the frames do not depend on where the chunks fall", () => {
    const stream = "\ufeff: hi\r\nevent: a\r\ndata: 1\r\ndata:  2\r\n\r\ndata: 3\n\nevent: b\rdata: 4\r\rdata\n\n\nid: 9\ndata: last";
    const expected = [{ event: "a", data: "1\n 2" }, { data: "3" }, { event: "b", data: "4" }, { data: "" }, { data: "last" }];
    expect(parse([stream])).toEqual(expected);
    expect(parse([...stream])).toEqual(expected);
    for (let i = 0; i <= stream.length; i += 1) {
      for (let j = i; j <= stream.length; j += 7) expect(parse([stream.slice(0, i), stream.slice(i, j), stream.slice(j)])).toEqual(expected);
    }
  });
});
