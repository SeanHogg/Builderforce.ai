import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readPackageJsonSync } from "./package-json.js";

let dir = "";

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "builderforce-package-json-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("readPackageJsonSync", () => {
  it("reads the manifest of a directory", () => {
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "demo" }));
    expect(readPackageJsonSync<{ name?: string }>(dir)?.name).toBe("demo");
  });

  it("is null when the manifest is missing or invalid", () => {
    expect(readPackageJsonSync(dir)).toBeNull();
    fs.writeFileSync(path.join(dir, "package.json"), "{ nope");
    expect(readPackageJsonSync(dir)).toBeNull();
  });
});
