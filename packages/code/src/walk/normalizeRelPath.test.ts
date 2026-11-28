import { describe, expect, it } from "vitest";
import { normalizeRelPath, normalizeRelPathKey, stripLeadingDotSlash, toPosixPath, toRepoKey } from "./glob.js";

describe("toRepoKey", () => {
  it("forward-slashes and drops one leading ./ or / run and every trailing slash", () => {
    expect(toRepoKey("src\\board\\a.ts")).toBe("src/board/a.ts");
    expect(toRepoKey(".\\src\\board\\")).toBe("src/board");
    expect(toRepoKey("/src/")).toBe("src");
    expect(toRepoKey("//src//")).toBe("src");
    expect(toRepoKey("./")).toBe("");
    expect(toRepoKey("")).toBe("");
  });

  it("does not trim, fold, lower-case or strip a second ./ or a dotfile", () => {
    expect(toRepoKey(" a ")).toBe(" a ");
    expect(toRepoKey("././a")).toBe("./a");
    expect(toRepoKey(".gitignore")).toBe(".gitignore");
    expect(toRepoKey("A/../B")).toBe("A/../B");
  });
});

describe("toPosixPath / stripLeadingDotSlash", () => {
  it("turns every backslash into a slash and nothing else", () => {
    expect(toPosixPath("a\\b\\c.ts")).toBe("a/b/c.ts");
    expect(toPosixPath(" .\\a\\ ")).toBe(" ./a/ ");
  });

  it("drops every leading ./ segment (also .//) but not a dotfile", () => {
    expect(stripLeadingDotSlash("./a")).toBe("a");
    expect(stripLeadingDotSlash("././a")).toBe("a");
    expect(stripLeadingDotSlash(".//a")).toBe("a");
    expect(stripLeadingDotSlash(".gitignore")).toBe(".gitignore");
    expect(stripLeadingDotSlash("a/./b")).toBe("a/./b");
  });
});

describe("normalizeRelPath / normalizeRelPathKey", () => {
  it("trims, forward-slashes and strips ./", () => {
    expect(normalizeRelPath("  .\\src\\a.ts ")).toBe("src/a.ts");
    expect(normalizeRelPath("././src/a.ts")).toBe("src/a.ts");
  });

  it("the key form also drops trailing slashes, so src/ and src are one key", () => {
    expect(normalizeRelPathKey("./src/")).toBe("src");
    expect(normalizeRelPathKey("src\\\\")).toBe("src");
    expect(normalizeRelPathKey("src")).toBe("src");
  });
});
