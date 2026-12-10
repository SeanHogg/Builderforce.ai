import { describe, expect, it } from "vitest";
import { stampLogLines } from "./launcherLogStamp";

const out = (text: string, serviceId = "web") => ({ serviceId, source: "output" as const, text });

describe("stampLogLines", () => {
  it("keeps a dated line's own instant and marks runtime lines", () => {
    expect(stampLogLines([], [{ ...out("a"), at: 7 }, { serviceId: "web", source: "runtime", text: "restart", at: 8 }], 100)).toEqual([
      { serviceId: "web", text: "a", at: 7 },
      { serviceId: "web", text: "restart", at: 8, source: "runtime" },
    ]);
  });

  it("dates an undated line with `now`", () => {
    expect(stampLogLines([], [out("a")], 100)).toEqual([{ serviceId: "web", text: "a", at: 100 }]);
  });

  it("regression: an undated line keeps the instant it was first seen across overlapping windows", () => {
    const first = stampLogLines([], [out("a"), out("b")], 100);
    const second = stampLogLines(first, [out("a"), out("b"), out("c")], 200);
    expect(second.map((line) => line.at)).toEqual([100, 100, 200]);
    const third = stampLogLines(second, [out("b"), out("c"), out("d")], 300);
    expect(third.map((line) => line.at)).toEqual([100, 200, 300]);
  });

  it("regression: a repeated identical undated line is a new line, dated now", () => {
    const first = stampLogLines([], [out("tick")], 100);
    const second = stampLogLines(first, [out("tick"), out("tick")], 200);
    expect(second.map((line) => line.at)).toEqual([100, 200]);
  });

  it("never dates a new line before the one ahead of it", () => {
    const first = stampLogLines([], [out("a")], 500);
    expect(stampLogLines(first, [out("a"), out("b")], 100).map((line) => line.at)).toEqual([500, 500]);
  });
});
