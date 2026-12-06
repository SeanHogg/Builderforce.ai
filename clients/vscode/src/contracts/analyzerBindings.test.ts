import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { analyzerBindingSpecs, bindingMismatches, NATIVE_BINDING_SCOPES, OXC_BINDING_SUFFIX } from "../../scripts/analyzer-bindings.mjs";

const lockEntry = (version: string, integrity = `sha512-${version}`) => ({ version, integrity });
const lockWith = (suffixes: string[]) => Object.fromEntries(NATIVE_BINDING_SCOPES.flatMap((scope) =>
  suffixes.map((s) => [`node_modules/${scope}/binding-${s}`, lockEntry(scope === "@oxc-parser" ? "0.161.0" : "11.24.2")])));
const ALL = Object.values(OXC_BINDING_SUFFIX);

describe("analyzerBindingSpecs", () => {
  it("regression: the universal package (no target) carries every target's native binding of both oxc packages", () => {
    const specs = analyzerBindingSpecs(lockWith([...ALL, "freebsd-x64"]), undefined);
    expect(specs).toHaveLength(ALL.length * 2);
    expect(specs.map((s) => s.name)).toContain("@oxc-parser/binding-win32-x64-msvc");
    expect(specs.map((s) => s.name)).toContain("@oxc-resolver/binding-linux-x64-musl");
    expect(specs.some((s) => s.name.includes("freebsd") || s.name.includes("wasm32"))).toBe(false);
    expect(specs.find((s) => s.name === "@oxc-resolver/binding-darwin-arm64")).toEqual({ name: "@oxc-resolver/binding-darwin-arm64", version: "11.24.2", integrity: "sha512-11.24.2" });
  });

  it("a platform-targeted package carries only its own binding (alpine is musl)", () => {
    expect(analyzerBindingSpecs(lockWith(ALL), "alpine-arm64").map((s) => s.name)).toEqual([
      "@oxc-parser/binding-linux-arm64-musl", "@oxc-resolver/binding-linux-arm64-musl",
    ]);
  });

  it("fails the build when the lockfile pins no binding for a wanted platform, or the target is unknown", () => {
    expect(() => analyzerBindingSpecs(lockWith(ALL.filter((s) => s !== "darwin-x64")), undefined)).toThrow(/@oxc-parser\/binding-darwin-x64, @oxc-resolver\/binding-darwin-x64/);
    expect(() => analyzerBindingSpecs(lockWith(ALL), "sunos-x64")).toThrow(/unknown vsce target/);
  });

  it("every binding the build needs is pinned in the real analyzers lockfile", () => {
    const lock = JSON.parse(readFileSync(path.join(__dirname, "..", "..", "analyzers", "package-lock.json"), "utf8")) as { packages: Record<string, { version?: string; integrity?: string }> };
    const specs = analyzerBindingSpecs(lock.packages, undefined);
    const parser = lock.packages["node_modules/oxc-parser"]!;
    expect(specs.filter((s) => s.name.startsWith("@oxc-parser/")).every((s) => s.version === parser.version)).toBe(true);
  });
});

describe("bindingMismatches", () => {
  const specs = [{ name: "@oxc-parser/binding-darwin-arm64", version: "0.161.0", integrity: "sha512-a" }];
  it("is empty only when the install matches the lockfile exactly", () => {
    expect(bindingMismatches(specs, { "node_modules/@oxc-parser/binding-darwin-arm64": { version: "0.161.0", integrity: "sha512-a" } })).toEqual([]);
    expect(bindingMismatches(specs, {})).toEqual(["@oxc-parser/binding-darwin-arm64: not installed"]);
    expect(bindingMismatches(specs, { "node_modules/@oxc-parser/binding-darwin-arm64": { version: "0.160.0", integrity: "sha512-a" } })).toEqual(["@oxc-parser/binding-darwin-arm64: 0.160.0 installed, 0.161.0 locked"]);
    expect(bindingMismatches(specs, { "node_modules/@oxc-parser/binding-darwin-arm64": { version: "0.161.0", integrity: "sha512-b" } })).toEqual(["@oxc-parser/binding-darwin-arm64: integrity differs from the lockfile"]);
  });
});
