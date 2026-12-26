import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { samePath } from "./samePath";

const root = path.resolve("some", "Folder");

describe("samePath", () => {
  it("ignores a trailing separator and resolves `..`", () => {
    expect(samePath(root, root + path.sep)).toBe(true);
    expect(samePath(root, path.join(root, "child") + path.sep + "..")).toBe(true);
    expect(samePath(root, path.join(root, "child"))).toBe(false);
  });

  it("ignores letter case on Windows only", () => {
    expect(samePath(root, root.toUpperCase())).toBe(process.platform === "win32");
  });
});
