/** `parseReviewReply` reading the reviewer's standards rubric (engineering-standards §2.3). */
import { describe, expect, it } from "vitest";
import { parseReviewReply } from "./shipPorts";

describe("parseReviewReply standards", () => {
  it("regression: a standards fail returns changes_requested with the folded blocking line and carries standards", () => {
    const reply = parseReviewReply(
      JSON.stringify({
        blocking: [],
        advisory: [],
        standards: [
          { id: "search-first", verdict: "pass" },
          { id: "whole-scope", verdict: "fail", at: "src/a.ts:12", note: "consumer not wired" },
        ],
      }),
    );
    expect(reply).toEqual({
      verdict: "changes_requested",
      findings: ["whole-scope: consumer not wired (src/a.ts:12)"],
      standards: [
        { id: "search-first", verdict: "pass" },
        { id: "whole-scope", verdict: "fail", at: "src/a.ts:12", note: "consumer not wired" },
      ],
    });
  });

  it("regression: a reply without standards parses as before", () => {
    expect(parseReviewReply(JSON.stringify({ blocking: ["src/b.ts:3 breaks"], advisory: ["nit"] }))).toEqual({
      verdict: "changes_requested",
      findings: ["src/b.ts:3 breaks"],
      advisories: ["nit"],
    });
    expect(parseReviewReply(JSON.stringify({ blocking: [], advisory: [] }))).toEqual({ verdict: "approved", findings: [] });
  });

  it("regression: a standards fail that repeats a line already in blocking is listed once", () => {
    const reply = parseReviewReply(
      JSON.stringify({
        blocking: ["whole-scope: consumer not wired (src/a.ts:12)"],
        advisory: [],
        standards: [{ id: "whole-scope", verdict: "fail", at: "src/a.ts:12", note: "consumer not wired" }],
      }),
    );
    expect(reply).toMatchObject({ verdict: "changes_requested", findings: ["whole-scope: consumer not wired (src/a.ts:12)"] });
  });

  it("a standards fail with a different line is still added after the reviewer's blocking", () => {
    const reply = parseReviewReply(
      JSON.stringify({ blocking: ["src/b.ts:3 breaks"], standards: [{ id: "search-first", verdict: "fail", at: "src/c.ts:9", note: "second copy" }] }),
    );
    expect(reply).toMatchObject({ findings: ["src/b.ts:3 breaks", "search-first: second copy (src/c.ts:9)"] });
  });

  it("regression: a malformed standards entry is reported as an advisory, not dropped", () => {
    const reply = parseReviewReply(
      JSON.stringify({ blocking: [], advisory: [], standards: [{ id: "nope", verdict: "pass" }, { id: "one-system", verdict: "pass" }] }),
    );
    expect(reply).toEqual({
      verdict: "approved",
      findings: [],
      advisories: ['(reviewer standards entry ignored: standards[0]: unknown id "nope")'],
      standards: [{ id: "one-system", verdict: "pass" }],
    });
  });

  it("regression: a fail of a rules-decided standard is not the reviewer's to give: ignored, reported, never blocking", () => {
    const reply = parseReviewReply(JSON.stringify({ blocking: [], standards: [{ id: "dry", verdict: "fail", note: "copy" }] }));
    expect(reply).toEqual({
      verdict: "approved",
      findings: [],
      advisories: ['(reviewer standards entry ignored: standards[0]: "dry" is not in the review rubric)'],
    });
  });

  it("regression: a UI standard answered for a change with no UI file is ignored; with one it blocks", () => {
    const raw = JSON.stringify({ blocking: [], standards: [{ id: "theme-tokens", verdict: "fail", at: "web/Card.tsx:3" }] });
    expect(parseReviewReply(raw, { uiChanged: false })).toMatchObject({ verdict: "approved", findings: [] });
    expect(parseReviewReply(raw, { uiChanged: true })).toMatchObject({ verdict: "changes_requested", findings: ["theme-tokens (web/Card.tsx:3)"] });
  });

  it("regression: a reply answering only the standards rubric is a verdict, and its fail blocks", () => {
    const reply = parseReviewReply(JSON.stringify({ standards: [{ id: "whole-scope", verdict: "fail", note: "not wired" }] }));
    expect(reply).toMatchObject({ verdict: "changes_requested", findings: ["whole-scope: not wired"] });
  });
});
