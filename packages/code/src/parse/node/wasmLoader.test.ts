import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { packageRootOf } from "./wasmLoader.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const temporary: string[] = [];
afterEach(() => {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("packageRootOf", () => {
  it("finds packages/code from this module's directory", () => {
    expect(packageRootOf(HERE)).toBe(path.resolve(HERE, "../../.."));
  });

  it("finds a published package's root from its flat dist/", () => {
    const root = mkdtempSync(path.join(tmpdir(), "package-root-"));
    temporary.push(root);
    mkdirSync(path.join(root, "dist"));
    writeFileSync(path.join(root, "package.json"), "{}");
    expect(packageRootOf(path.join(root, "dist"))).toBe(root);
  });

  it("throws at the filesystem root instead of guessing", () => {
    expect(() => packageRootOf(path.parse(HERE).root)).toThrow(/No package\.json/);
  });
});
