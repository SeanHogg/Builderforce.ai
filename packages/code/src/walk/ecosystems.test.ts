import { describe, expect, it } from "vitest";
import {
  ECOSYSTEMS, isEcosystemFileName, isScopeManifestName, PROJECT_MANIFEST_NAMES, SCOPE_MANIFEST_GLOBS, SCOPE_MANIFEST_NAMES, SCOPE_MANIFEST_PATTERNS, scopeEcosystemsOfManifest,
} from "./ecosystems.js";
import { isMarkedSkipDir, MARKED_SKIP_DIRS } from "./skipDirs.js";

describe("the ONE ecosystem registry", () => {
  it("regression: the project manifests are the four that name a project, in the precedence the systems reader used", () => {
    expect(PROJECT_MANIFEST_NAMES).toEqual(["package.json", "Cargo.toml", "pyproject.toml", "go.mod"]);
  });

  it("regression: the scope manifests are every package manifest, and a config file (wrangler.toml) or marker is none", () => {
    expect([...SCOPE_MANIFEST_NAMES].sort()).toEqual([
      "CMakeLists.txt", "Cargo.toml", "Gemfile", "Package.swift", "build.gradle", "build.gradle.kts", "composer.json", "go.mod",
      "meson.build", "package.json", "pom.xml", "pyproject.toml", "setup.py",
    ]);
    expect(SCOPE_MANIFEST_PATTERNS.some((re) => re.test("App.csproj"))).toBe(true);
    for (const name of ["wrangler.toml", "requirements.txt", "mix.exs", "App.sln", "packages.config", "Cargo.lock"]) expect(isScopeManifestName(name), name).toBe(false);
    expect(isScopeManifestName("src/App.csproj".split("/").pop() ?? "")).toBe(true);
  });

  it("maps a manifest to its ecosystems; pom.xml and build.gradle both hold Java and Kotlin", () => {
    expect(scopeEcosystemsOfManifest("pom.xml").map((e) => e.ecosystem)).toEqual(["maven"]);
    expect(scopeEcosystemsOfManifest("build.gradle.kts").flatMap((e) => e.languages)).toEqual(["java", "kotlin"]);
    expect(scopeEcosystemsOfManifest("CMakeLists.txt")[0]?.outermost).toBe(true);
    expect(scopeEcosystemsOfManifest("README.md")).toEqual([]);
  });

  it("regression: a codebase scan lists every manifest and marker the editor listed before (plus the new ecosystems)", () => {
    for (const name of [
      "package.json", "pyproject.toml", "requirements.txt", "Cargo.toml", "go.mod", "pom.xml", "build.gradle", "Gemfile", "composer.json",
      "wrangler.toml", "App.csproj", "App.sln", "build.gradle.kts", "Package.swift", "CMakeLists.txt", "meson.build", "setup.py",
    ]) expect(isEcosystemFileName(name), name).toBe(true);
    for (const name of ["index.ts", "README.md", "tsconfig.json", "package-lock.json"]) expect(isEcosystemFileName(name), name).toBe(false);
  });

  it("every ecosystem id is unique and every marked skip rule comes from a registry row", () => {
    const ids = ECOSYSTEMS.map((e) => e.ecosystem);
    expect(new Set(ids).size).toBe(ids.length);
    for (const rule of MARKED_SKIP_DIRS) expect(ids).toContain(rule.ecosystem);
  });

  it("regression: the derived marked skip rules keep the .NET marker semantics", () => {
    expect(isMarkedSkipDir("packages", ["App.csproj"])).toBe(false); // NuGet packages/ only beside packages.config or a .sln
    expect(isMarkedSkipDir("bin", ["packages.config"])).toBe(false); // bin/obj only beside a .sln / .csproj / .fsproj
    expect(isMarkedSkipDir("obj", ["Lib.fsproj"])).toBe(true);
    expect(isMarkedSkipDir("env", ["requirements.txt"])).toBe(true);
    expect(isMarkedSkipDir("env", ["setup.py"])).toBe(true);
    expect(isMarkedSkipDir("build", ["build.gradle"])).toBe(true);
    expect(isMarkedSkipDir("vendor", ["Cargo.toml"])).toBe(false);
  });

  it("regression: every pattern manifest has its git glob, and the glob names what the pattern matches (no hand-appended *.csproj)", () => {
    expect(SCOPE_MANIFEST_GLOBS).toEqual(["*.csproj"]);
    for (const e of ECOSYSTEMS.filter((row) => row.manifestPattern)) {
      expect(e.manifestGlob, e.ecosystem).toBeDefined();
      expect(e.manifestPattern?.test((e.manifestGlob ?? "").replace("*", "App")), e.ecosystem).toBe(true);
    }
  });

  it("regression: .sln / .fsproj / .csproj markers match in any letter case", () => {
    expect(isEcosystemFileName("App.SLN")).toBe(true);
    expect(isEcosystemFileName("Lib.FsProj")).toBe(true);
    expect(isScopeManifestName("App.CSPROJ")).toBe(true);
    expect(isMarkedSkipDir("bin", ["App.Sln"])).toBe(true);
    expect(isMarkedSkipDir("obj", ["Lib.FSPROJ"])).toBe(true);
    expect(isMarkedSkipDir("packages", ["All.SLN"])).toBe(true);
  });

  it("regression: Gradle's target and build are skipped beside any build.gradle* file, as the combined Maven/Gradle rule did", () => {
    expect(isMarkedSkipDir("target", ["build.gradle"])).toBe(true);
    expect(isMarkedSkipDir("target", ["build.gradle.kts"])).toBe(true);
    expect(isMarkedSkipDir("build", ["build.gradle.kts"])).toBe(true);
    expect(isMarkedSkipDir("target", ["pom.xml"])).toBe(true);
    expect(isMarkedSkipDir("target", ["settings.gradle"])).toBe(false);
  });

  it("regression: caseInsensitive matches exact names and name patterns in any letter case; the default stays exact", () => {
    for (const name of ["Package.JSON", "CARGO.TOML", "Build.Gradle.KTS", "requirements.TXT"]) {
      expect(isEcosystemFileName(name, { caseInsensitive: true }), name).toBe(true);
      expect(isEcosystemFileName(name), name).toBe(false);
    }
    expect(isScopeManifestName("Package.JSON", { caseInsensitive: true })).toBe(true);
    expect(isScopeManifestName("CARGO.TOML", { caseInsensitive: true })).toBe(true);
    expect(isScopeManifestName("CARGO.TOML")).toBe(false);
    expect(scopeEcosystemsOfManifest("POM.XML", { caseInsensitive: true }).map((e) => e.ecosystem)).toEqual(["maven"]);
    expect(isMarkedSkipDir("target", ["BUILD.GRADLE"])).toBe(false); // skip rules keep exact names
    for (const name of ["package.json.bak", "README.md", "Cargo.lock"]) expect(isEcosystemFileName(name, { caseInsensitive: true }), name).toBe(false);
  });
});
