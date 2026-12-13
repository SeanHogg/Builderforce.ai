import { describe, expect, it } from "vitest";
import { isDependencyOrBuildPath, isMarkedSkipDir, isSkippedDirName, isSkippedFileName, WORKSPACE_SKIP_DIRS } from "./skipDirs.js";

describe("ecosystem dependency / build folders are skipped, one list", () => {
  const unconditional: Array<[string, string[]]> = [
    ["js", ["node_modules", "bower_components", "jspm_packages", ".pnpm-store", ".next", ".nuxt", ".svelte-kit", ".turbo", ".parcel-cache", "dist", "out", "build", "coverage", ".vercel", ".wrangler"]],
    ["python", [".venv", "venv", "__pycache__", "site-packages", ".tox", ".nox", ".mypy_cache", ".pytest_cache", ".ruff_cache", "pkg.egg-info"]],
    ["dotnet", [".vs"]],
    ["java", [".gradle", ".m2", "target", ".idea"]],
    ["rust", ["target"]],
    ["go/php/ruby", ["vendor", ".bundle"]],
    ["swift", ["Pods", ".build", "DerivedData", "Carthage"]],
    ["dart", [".dart_tool", ".pub-cache"]],
    ["elixir", ["_build"]],
    ["haskell", [".stack-work", "dist-newstyle"]],
    ["cpp", ["CMakeFiles", "cmake-build-debug"]],
    ["vcs", [".git", ".hg", ".svn"]],
  ];
  it.each(unconditional)("%s", (_ecosystem, names) => {
    for (const name of names) expect(isSkippedDirName(name, WORKSPACE_SKIP_DIRS), name).toBe(true);
  });

  const marked: Array<[string, string, string[]]> = [
    ["packages", "NuGet", ["App.sln"]],
    ["packages", "NuGet config", ["packages.config"]],
    ["bin", ".NET", ["App.csproj"]],
    ["obj", ".NET", ["App.sln"]],
    ["env", "python", ["pyproject.toml"]],
    ["deps", "elixir", ["mix.exs"]],
    ["target", "maven", ["pom.xml"]],
    ["build", "gradle", ["build.gradle.kts"]],
    ["vendor", "go", ["go.mod"]],
    ["vendor", "php", ["composer.json"]],
    ["vendor", "ruby", ["Gemfile"]],
    ["target", "cargo", ["Cargo.toml"]],
  ];
  it.each(marked)("%s is skipped beside its %s marker", (name, _ecosystem, siblings) => {
    expect(isMarkedSkipDir(name, siblings)).toBe(true);
  });

  it("regression: this repo's own packages/ source folder (package.json, no .sln) is NOT skipped", () => {
    expect(isMarkedSkipDir("packages", ["package.json", "packages", "clients"])).toBe(false);
    expect(isSkippedDirName("packages", WORKSPACE_SKIP_DIRS)).toBe(false);
    expect(isMarkedSkipDir("bin", ["package.json"])).toBe(false); // a JS package's bin/ holds its CLI
    expect(isMarkedSkipDir("env", ["package.json"])).toBe(false);
    expect(isMarkedSkipDir("deps", ["package.json"])).toBe(false);
  });

  const paths: Array<[string, string, boolean]> = [
    ["js", "app/node_modules/x/i.js", true], ["js", "a/dist/b.js", true], ["python", "svc/.venv/lib/x.py", true], ["python", "a/pkg.egg-info/x.txt", true],
    ["java", "a/.gradle/x", true], ["swift", "ios/Pods/x.swift", true], ["dart", ".dart_tool/x", true], ["vcs", "r/.git/config", true],
    ["cpp", "cmake-build-release/x.o", true], ["source", "src/app/x.ts", false], ["file named like a dir", "src/dist", false],
  ];
  it.each(paths)("isDependencyOrBuildPath %s: %s", (_ecosystem, path, expected) => {
    expect(isDependencyOrBuildPath(path)).toBe(expected);
    expect(isDependencyOrBuildPath(path.replace(/\//g, "\\"))).toBe(expected);
  });

  it("regression: packages/foo/src/x.ts is not skipped without a marker, and is skipped beside a .sln", () => {
    expect(isDependencyOrBuildPath("packages/foo/src/x.ts")).toBe(false);
    expect(isDependencyOrBuildPath("packages/foo/src/x.ts", () => ["package.json"])).toBe(false);
    expect(isDependencyOrBuildPath("packages/foo/x.dll", (dir) => (dir === "" ? ["App.sln", "packages"] : undefined))).toBe(true);
    expect(isDependencyOrBuildPath("a/packages/foo/x.dll", (dir) => (dir === "a" ? ["packages.config"] : undefined))).toBe(true);
    expect(isDependencyOrBuildPath("a/packages/foo/x.dll", (dir) => (dir === "" ? ["App.sln"] : undefined))).toBe(false);
  });

  it("skips packaged archives and native binaries by file name", () => {
    for (const name of ["a.vsix", "B.ZIP", "x.tgz", "t.exe", "l.dll", "m.node"]) expect(isSkippedFileName(name), name).toBe(true);
    expect(isSkippedFileName("a.ts")).toBe(false);
  });
});
