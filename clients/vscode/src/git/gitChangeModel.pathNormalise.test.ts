import { describe, expect, it } from "vitest";
import { contains, normalizePath, relativeTo } from "./gitChangeModel";

describe("gitChangeModel path normalisation (shared toPosixPath)", () => {
  it("regression: backslashes become slashes, trailing slashes drop, case folds", () => {
    expect(normalizePath("C:\\Repo\\Src\\\\")).toBe("c:/repo/src");
  });

  it("regression: a Windows folder is contained by a POSIX-spelled repo root", () => {
    expect(contains("C:/repo", "C:\\repo\\pkg")).toBe(true);
  });

  it("regression: relativeTo keeps the file's own casing but returns a POSIX path", () => {
    expect(relativeTo("C:\\repo", "C:\\repo\\Src\\A.ts")).toBe("Src/A.ts");
  });
});
