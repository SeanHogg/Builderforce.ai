import { describe, expect, it } from "vitest";
import { globMatcher, globMatcherWith, matchGlob } from "./glob.js";

const PATHS = ["README.md", "docs/ROADMAP.md", "src/index.ts", "src/a/b.ts", "src/a/b.test.ts", "api/src/x/relay/A.ts"];
const PATTERNS = ["ROADMAP.md", "src/**/*.ts", "src/*.ts", "**/*.test.*", "api/src/**/relay/**", "*.md"];

describe("globMatcher", () => {
  it("regression: matchGlob keeps its behaviour now that it is built on the compiled matcher", () => {
    for (const pattern of PATTERNS) {
      const match = globMatcher(pattern);
      for (const path of PATHS) expect(match(path)).toBe(matchGlob(path, pattern));
    }
  });

  it("compiles once and tests many paths, with the basename rule for a slash-free pattern", () => {
    const md = globMatcher("*.md");
    expect(PATHS.filter(md)).toEqual(["README.md", "docs/ROADMAP.md"]);
    const nested = globMatcher("src/**/*.ts");
    expect(PATHS.filter(nested)).toEqual(["src/index.ts", "src/a/b.ts", "src/a/b.test.ts"]);
  });

  it("regression: a case-sensitive matcher keeps the basename rule and tells `use*` from `User*`", () => {
    const hook = globMatcherWith("use*.ts*", { caseSensitive: true });
    expect(hook("src/hooks/useStore.ts")).toBe(true);
    expect(hook("src/components/UserCard.tsx")).toBe(false);
    expect(globMatcher("use*.ts*")("src/components/UserCard.tsx")).toBe(true);
  });
});
