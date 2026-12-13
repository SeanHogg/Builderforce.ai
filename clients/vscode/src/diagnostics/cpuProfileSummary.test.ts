import { describe, expect, it } from "vitest";
import { selfTimeText, topSelfTime } from "./cpuProfileSummary";

const frame = (id: number, functionName: string, url = "file:///a.js", lineNumber = 0) => ({ id, callFrame: { functionName, url, lineNumber } });

describe("topSelfTime", () => {
  const profile = {
    nodes: [frame(1, "(root)"), frame(2, "parse", "file:///p.js", 11), frame(3, "hash", "file:///h.js", 4), frame(4, "(idle)"), frame(5, "")],
    samples: [2, 2, 3, 4, 4, 4, 5, 2],
    timeDeltas: [1000, 1000, 5000, 9000, 9000, 9000, 500, 1000],
  };

  it("sums self time per function, largest first, skipping idle/root frames", () => {
    const top = topSelfTime(profile, 5);
    expect(top.map((e) => [e.functionName, e.selfMs])).toEqual([["hash", 5], ["parse", 3], ["(anonymous)", 1]]);
    expect(top[0]).toMatchObject({ url: "file:///h.js", line: 5 });
  });

  it("keeps only the requested count", () => {
    expect(topSelfTime(profile, 1)).toHaveLength(1);
  });

  it("a malformed or empty profile yields nothing", () => {
    expect(topSelfTime(undefined)).toEqual([]);
    expect(topSelfTime({})).toEqual([]);
    expect(topSelfTime({ nodes: [], samples: [] })).toEqual([]);
  });

  it("formats `name (url:line) Nms`", () => {
    expect(selfTimeText({ functionName: "parse", url: "file:///p.js", line: 12, selfMs: 40 })).toBe("parse (file:///p.js:12) 40ms");
    expect(selfTimeText({ functionName: "x", url: "", line: 0, selfMs: 1 })).toBe("x (native) 1ms");
  });
});
