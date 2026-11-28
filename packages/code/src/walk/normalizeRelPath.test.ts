import { describe, expect, it } from "vitest";
import { normalizeRelPath, normalizeRelPathKey, stripLeadingDotSlash, toPosixPath } from "./glob.js";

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
