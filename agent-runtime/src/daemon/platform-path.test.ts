import path from "node:path";
import { describe, expect, it } from "vitest";
import { getPathModule, normalizePathForCompare } from "./platform-path.js";

describe("getPathModule", () => {
  it("follows the target platform, not the host", () => {
    expect(getPathModule("win32")).toBe(path.win32);
    expect(getPathModule("darwin")).toBe(path.posix);
    expect(getPathModule("linux")).toBe(path.posix);
  });
});

describe("normalizePathForCompare", () => {
  it("lowercases and uses forward slashes on Windows", () => {
    expect(normalizePathForCompare("C:\\Program Files\\.\\NodeJS\\node.exe", "win32")).toBe(
      "c:/program files/nodejs/node.exe",
    );
  });

  it("keeps case on POSIX platforms", () => {
    expect(normalizePathForCompare("/Users/Me/../You/bin", "darwin")).toBe("/Users/You/bin");
  });
});
