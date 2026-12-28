import { describe, expect, it } from "vitest";
import { ENGINEERING_STANDARDS, isReviewedStandard } from "@builderforce/agent-tools";
import { budgetReviewDiff, reviewDiffPaths, reviewPrompt } from "./reviewPrompt.js";

const prompt = reviewPrompt({ diff: "diff --git a/x.ts b/x.ts\n+1", evidence: "tsc: pass" });

describe("reviewPrompt", () => {
  it("regression: lists every reviewed standard from the registry as `- <id>: <text>`", () => {
    const reviewed = ENGINEERING_STANDARDS.filter(isReviewedStandard);
    expect(reviewed.length).toBeGreaterThan(0);
    for (const s of reviewed) expect(prompt).toContain(`- ${s.id}: ${s.text}`);
  });

  it("regression: lists no rules-only standard", () => {
    expect(prompt).not.toContain("- catch-reports:");
    for (const s of ENGINEERING_STANDARDS.filter((x) => !isReviewedStandard(x))) {
      expect(prompt).not.toContain(`- ${s.id}:`);
    }
  });

  it("regression: the JSON reply line asks for standards", () => {
    const jsonLine = prompt.split("\n").find((l) => l.startsWith("Reply with a JSON object"));
    expect(jsonLine).toContain('"standards": [{"id": string, "verdict": "pass" | "fail"');
    expect(jsonLine).toContain('"blocking": string[], "advisory": string[]');
  });

  it("keeps the rubric after the EXHAUSTIVE line", () => {
    expect(prompt.indexOf("## Standards rubric")).toBeGreaterThan(prompt.indexOf("Be EXHAUSTIVE"));
  });

  it("regression: a change that touched no UI file is not asked the UI standards; the rest stay", () => {
    const reviewedUi = ENGINEERING_STANDARDS.filter((s) => isReviewedStandard(s) && s.appliesTo === "ui");
    expect(reviewedUi.length).toBeGreaterThan(0);
    const noUi = reviewPrompt({ diff: "diff --git a/x.ts b/x.ts\n+1", evidence: "", uiChanged: false });
    for (const s of reviewedUi) expect(noUi).not.toContain(`- ${s.id}:`);
    for (const s of ENGINEERING_STANDARDS.filter((x) => isReviewedStandard(x) && x.appliesTo !== "ui")) expect(noUi).toContain(`- ${s.id}: ${s.text}`);
  });

  it("regression: a UI change, or one the host could not classify, is asked the UI standards", () => {
    const reviewedUi = ENGINEERING_STANDARDS.filter((s) => isReviewedStandard(s) && s.appliesTo === "ui");
    const ui = reviewPrompt({ diff: "diff --git a/x.tsx b/x.tsx\n+1", evidence: "", uiChanged: true });
    for (const s of reviewedUi) {
      expect(ui).toContain(`- ${s.id}: ${s.text}`);
      expect(prompt).toContain(`- ${s.id}: ${s.text}`);
    }
  });
});

describe("reviewDiffPaths", () => {
  it("lists every file a diff touches, in order", () => {
    const diff = "diff --git a/src/a.ts b/src/a.ts\n+1\ndiff --git a/web/B.tsx b/web/B.tsx\n-2\n";
    expect(reviewDiffPaths(diff)).toEqual(["src/a.ts", "web/B.tsx"]);
  });

  it("is empty for text that names no file", () => {
    expect(reviewDiffPaths("")).toEqual([]);
    expect(reviewDiffPaths("diff")).toEqual([]);
  });
});

describe("budgetReviewDiff", () => {
  it("passes a diff within budget through unchanged", () => {
    const diff = "diff --git a/a.ts b/a.ts\n+const a = 1;\n";
    expect(budgetReviewDiff(diff)).toBe(diff);
  });
});
