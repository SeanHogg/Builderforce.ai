import { expect, it } from "vitest";
import { globDirectoryFilter, globMatcherInScope } from "./glob.js";

it("regression: a reused scoped matcher accepts both path forms and excludes siblings", () => {
  const paths = ["src/lib/a.ts", "src/lib/b.TS", "src/lib/test/c.ts", "src/library/d.ts", "lib/e.ts"];
  for (const pattern of ["lib/**/*.ts", "src/lib/**/*.ts"]) {
    const matches = globMatcherInScope(pattern, "./src/");
    const enter = globDirectoryFilter(pattern, "./src/");
    expect(["", "src", "src/lib", "src/lib/test", "src/library", "lib"].filter(enter))
      .toEqual(["", "src", "src/lib", "src/lib/test"]);
    expect(paths.filter(matches)).toEqual(paths.slice(0, 3));
    expect(matches("src\\lib\\a.ts")).toBe(true);
    expect(matches("src2/lib/a.ts")).toBe(false);
  }
});

it("keeps basename matching at any depth within the selected subtree", () => {
  const enter = globDirectoryFilter("README.md", "src/lib");
  const matches = globMatcherInScope("README.md", "src/lib");
  expect(["src", "src/lib", "src/lib/a", "src/lib2"].filter(enter)).toEqual(["src", "src/lib", "src/lib/a"]);
  expect(["src/lib/a/readme.md", "src/lib2/README.md", "src/lib/README.md"].filter(matches))
    .toEqual(["src/lib/a/readme.md", "src/lib/README.md"]);
});
