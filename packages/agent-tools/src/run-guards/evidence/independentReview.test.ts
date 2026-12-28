/**
 * AE-09 acceptance — independent agent review, through THE ship review gate (`reviewGate`).
 *
 *  1. The reviewer identity must differ from every author identity.
 *  2. The review is bound to the hash of the exact diff it read.
 *  3. A review of an earlier revision is stale: refused, and a fresh review of the
 *     current revision clears it.
 *
 * Diff hashes come from the shared `contentHash` digest, over real diff text.
 */
import { describe, expect, it } from "vitest";
import { contentHash } from "../fingerprint.js";
import { reviewGate, type ReviewVerdict } from "./gates.js";

const REV1 = [
  "diff --git a/src/a.ts b/src/a.ts",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -1 +1 @@",
  "-export const a = 1;",
  "+export const a = 2;",
].join("\n");
const REV2 = `${REV1}\n+export const b = 3;`;

const AUTHORS = ["claude-sonnet-author", "gpt-author"];

function approvedReview(reviewerModel: string, diffText: string): ReviewVerdict {
  return { reviewerModel, verdict: "approved", diffHash: contentHash(diffText), findings: [] };
}

describe("AE-09 independent review", () => {
  it("the two revisions hash differently — the binding is to the exact diff bytes", () => {
    expect(contentHash(REV1)).not.toBe(contentHash(REV2));
    expect(contentHash(REV1)).toBe(contentHash(`${REV1}`));
  });

  it("refuses a review whose reviewer is any author identity", () => {
    for (const author of AUTHORS) {
      const v = reviewGate(approvedReview(author, REV1), AUTHORS, contentHash(REV1));
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.reason).toContain(`reviewer ${author} is one of the author models`);
    }
  });

  it("passes an approved review by a different identity over the current diff", () => {
    expect(reviewGate(approvedReview("opus-reviewer", REV1), AUTHORS, contentHash(REV1))).toEqual({
      ok: true,
      unavailable: [],
    });
  });

  it("refuses a review of an earlier revision as stale, then clears on a fresh review of the current diff", () => {
    const stale = reviewGate(approvedReview("opus-reviewer", REV1), AUTHORS, contentHash(REV2));
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.reason).toContain("the diff changed after the review was recorded");

    const fresh = reviewGate(approvedReview("opus-reviewer", REV2), AUTHORS, contentHash(REV2));
    expect(fresh.ok).toBe(true);
  });

  it("a review bound to a LATER revision does not bless the current one either — any hash mismatch is stale", () => {
    const v = reviewGate(approvedReview("opus-reviewer", REV2), AUTHORS, contentHash(REV1));
    expect(v.ok).toBe(false);
  });

  it("identity is checked before freshness: a self-review of the current diff is still refused", () => {
    const v = reviewGate(approvedReview("gpt-author", REV2), AUTHORS, contentHash(REV2));
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.reason).toContain("author models");
  });

  it("an author identity written with other case or surrounding spaces is still the author", () => {
    for (const variant of ["Claude-Sonnet-Author", " claude-sonnet-author ", "GPT-AUTHOR\t"]) {
      const v = reviewGate(approvedReview(variant, REV1), AUTHORS, contentHash(REV1));
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.reason).toContain("author models");
    }
    // The normalisation applies to the author list too.
    expect(reviewGate(approvedReview("gpt-author", REV1), ["  GPT-Author "], contentHash(REV1)).ok).toBe(false);
  });

  it("refuses an empty or whitespace-only reviewer — independence cannot be shown", () => {
    for (const blank of ["", "   ", "\t\n"]) {
      const v = reviewGate(approvedReview(blank, REV1), AUTHORS, contentHash(REV1));
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.reason).toContain("names no reviewer");
    }
    // Even with no author list at all.
    expect(reviewGate(approvedReview(" ", REV1), [], contentHash(REV1)).ok).toBe(false);
  });

  it("no review at all holds the ship", () => {
    const v = reviewGate(undefined, AUTHORS, contentHash(REV1));
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.reason).toContain("no independent review");
  });
});
