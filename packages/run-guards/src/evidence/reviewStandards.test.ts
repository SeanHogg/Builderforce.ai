import { describe, expect, it } from "vitest";
import { readReviewStandards, repeatedStandardFails, reviewRubric, standardFailsAsBlocking } from "./reviewStandards.js";

describe("readReviewStandards", () => {
  it("regression: an absent or non-array standards value reads as nothing, with nothing ignored", () => {
    for (const raw of [undefined, null, "dry", 3, { id: "dry", verdict: "fail" }]) {
      expect(readReviewStandards(raw)).toEqual({ standards: [], ignored: [] });
    }
  });

  it("regression: keeps a well-formed entry, case-insensitive verdict, at/note only when non-empty", () => {
    const { standards, ignored } = readReviewStandards([
      { id: "search-first", verdict: "PASS" },
      { id: "whole-scope", verdict: "fail", at: "src/a.ts:12", note: "consumer not wired" },
      { id: "neighbour-pattern", verdict: "fail", at: "  ", note: "" },
    ]);
    expect(ignored).toEqual([]);
    expect(standards).toEqual([
      { id: "search-first", verdict: "pass" },
      { id: "whole-scope", verdict: "fail", at: "src/a.ts:12", note: "consumer not wired" },
      { id: "neighbour-pattern", verdict: "fail" },
    ]);
  });

  it("regression: a malformed entry is not kept and its reason is reported in ignored", () => {
    const { standards, ignored } = readReviewStandards([
      { id: "foo", verdict: "fail" },
      { id: "one-system", verdict: "maybe" },
      "dry",
      { verdict: "pass" },
      { id: "end-state-first", verdict: "pass" },
    ]);
    expect(standards).toEqual([{ id: "end-state-first", verdict: "pass" }]);
    expect(ignored).toEqual([
      'standards[0]: unknown id "foo"',
      "standards[1]: verdict must be pass or fail",
      "standards[2]: not an object",
      "standards[3]: missing id",
    ]);
  });
});

describe("standardFailsAsBlocking", () => {
  it("regression: maps each fail to `<id>: <note> (<at>)` and leaves out the absent parts", () => {
    expect(
      standardFailsAsBlocking([
        { id: "whole-scope", verdict: "fail", at: "src/a.ts:12", note: "consumer not wired" },
        { id: "neighbour-pattern", verdict: "fail", note: "differs from siblings" },
        { id: "end-state-first", verdict: "fail", at: "src/b.ts:3" },
        { id: "one-system", verdict: "fail" },
        { id: "search-first", verdict: "pass", note: "reused the registry" },
      ]),
    ).toEqual([
      "whole-scope: consumer not wired (src/a.ts:12)",
      "neighbour-pattern: differs from siblings",
      "end-state-first (src/b.ts:3)",
      "one-system",
    ]);
  });

  it("returns nothing when every standard passed", () => {
    expect(standardFailsAsBlocking([{ id: "dry", verdict: "pass" }])).toEqual([]);
  });
});

describe("reviewRubric and the answers it accepts", () => {
  it("regression: the rubric is the reviewed standards only, without the UI ones when no UI file changed", () => {
    const ids = (uiChanged?: boolean) => reviewRubric({ uiChanged }).map((s) => s.id);
    expect(ids()).toContain("theme-tokens");
    expect(ids(false)).not.toContain("theme-tokens");
    expect(ids(true)).toContain("theme-tokens");
    expect(ids()).not.toContain("dry");
    expect(ids()).not.toContain("i18n");
    expect(reviewRubric().every((s) => s.decidedBy.kind !== "rules")).toBe(true);
  });

  it("regression: an answer for a rules-only standard, or a UI one outside the asked rubric, is ignored with its reason", () => {
    const { standards, ignored } = readReviewStandards(
      [{ id: "dry", verdict: "fail" }, { id: "theme-tokens", verdict: "fail" }, { id: "one-system", verdict: "pass" }],
      { uiChanged: false },
    );
    expect(standards).toEqual([{ id: "one-system", verdict: "pass" }]);
    expect(ignored).toEqual(['standards[0]: "dry" is not in the review rubric', 'standards[1]: "theme-tokens" is not in the review rubric']);
  });
});

describe("repeatedStandardFails", () => {
  it("regression: a standard failing again blocks however reworded; a first-time fail and a pass do not", () => {
    const prior = ["whole-scope: consumer not wired (src/a.ts:12)", "src/b.ts:3 breaks"];
    expect(repeatedStandardFails([
      { id: "whole-scope", verdict: "fail", note: "still not wired", at: "src/a.ts:30" },
      { id: "one-system", verdict: "fail" },
      { id: "search-first", verdict: "pass" },
    ], prior)).toEqual(["whole-scope: still not wired (src/a.ts:30)"]);
    expect(repeatedStandardFails(undefined, prior)).toEqual([]);
  });
});
