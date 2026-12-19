/** The reviewer is asked the UI standards only when the diff touched a UI file (engineering-standards §2.3, `appliesTo: 'ui'`). */
import { describe, expect, it } from "vitest";
import { changesUi, createReviewerPort } from "./reviewerPort";

const TS_DIFF = "diff --git a/src/a.ts b/src/a.ts\n+const a = 1;\n";
const UI_DIFF = "diff --git a/web/Card.tsx b/web/Card.tsx\n+<div />\n";

/** The prompt the reviewer sub-run was asked for this diff. */
async function promptFor(diff: string): Promise<string> {
  let asked = "";
  const reviewer = createReviewerPort({
    availableModels: ["reviewer"],
    hashDiff: () => "h",
    runReviewSubRun: async ({ prompt }) => { asked = prompt; return { verdict: "approved", findings: [] }; },
  });
  await reviewer.review({ repo: "/r", diff, evidence: "", authorModels: ["author"] });
  return asked;
}

describe("changesUi", () => {
  it("is true for a UI source file, false for a plain module, a test or an empty diff", () => {
    expect(changesUi(UI_DIFF)).toBe(true);
    expect(changesUi(TS_DIFF)).toBe(false);
    expect(changesUi("diff --git a/web/Card.test.tsx b/web/Card.test.tsx\n+1\n")).toBe(false);
    expect(changesUi("")).toBe(false);
  });
});

describe("createReviewerPort UI standards", () => {
  it("regression: a diff with no UI file is not asked the theme-tokens standard", async () => {
    expect(await promptFor(TS_DIFF)).not.toContain("- theme-tokens:");
  });

  it("regression: a diff touching a UI file is asked the theme-tokens standard", async () => {
    expect(await promptFor(UI_DIFF)).toContain("- theme-tokens:");
  });
});
