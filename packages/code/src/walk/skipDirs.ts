/**
 * skipDirs.ts — THE directory names no workspace walk descends into: build output,
 * dependencies, VCS stores and tool caches. One list for the definition index
 * (`node-symbols.ts`) and every knowledge review walker — the editor's and on-prem's
 * (`knowledge/fsDirectorySource.ts`) and the browser's (`@builderforce/knowledge-browser`)
 * — so the same folder gives the same graph on every host. Pure.
 */

/** Version-control stores. */
const VCS_DIRS: readonly string[] = [".git", ".hg", ".svn"];

/** Installed-dependency and language-environment directories (never a workspace's own files, wherever they sit). */
const DEPENDENCY_DIRS: readonly string[] = ["node_modules", ".pnpm-store", ".venv", "venv", ".tox", "__pycache__"];

/** Version-control and dependency/environment directory names: safe to match ANYWHERE in an absolute path, because no project lives inside one (a build-output name like `out` or `build` can be a parent folder, so it is not in this set). */
const DEPENDENCY_AND_VCS_DIRS: ReadonlySet<string> = new Set([...VCS_DIRS, ...DEPENDENCY_DIRS]);

/** Whether `name` is a VCS store or an installed-dependency / language-environment directory. */
export const isDependencyDirName = (name: string): boolean => DEPENDENCY_AND_VCS_DIRS.has(name);

/**
 * Dependency / build-output / tool-cache folder names that are never source, by ecosystem (DATA, not branches). A name here is
 * skipped wherever it sits. Names that are ALSO ordinary source folders are in {@link MARKED_SKIP_DIRS} instead.
 */
export const ECOSYSTEM_SKIP_DIRS: Readonly<Record<string, readonly string[]>> = {
  js: ["node_modules", "bower_components", "jspm_packages", ".pnpm-store", ".next", ".nuxt", ".svelte-kit", ".turbo", ".parcel-cache", "dist", "out", "build", "coverage", ".vercel", ".wrangler", ".output", ".vscode-test"],
  python: [".venv", "venv", "__pycache__", "site-packages", ".tox", ".nox", ".mypy_cache", ".pytest_cache", ".ruff_cache"],
  dotnet: [".vs"],
  java: [".gradle", ".m2", "build"],
  ruby: [".bundle"],
  swift: ["Pods", ".build", "DerivedData", "Carthage"],
  dart: [".dart_tool", ".pub-cache"],
  elixir: ["_build"],
  haskell: [".stack-work", "dist-newstyle"],
  cpp: ["CMakeFiles"],
  vcs: [...VCS_DIRS],
  cache: [".cache"],
};

/**
 * Folders an index / review walk skips but a snapshot walk (which must see every user-edited file, {@link OUTPUT_DIRS}) still
 * enters: vendored dependencies and IDE state. Go / PHP / Ruby `vendor`, Maven / Cargo `target`, JetBrains `.idea`.
 */
const NOT_INDEXED_DIRS: Readonly<Record<string, readonly string[]>> = {
  vendored: ["vendor"],
  maven_cargo: ["target"],
  ide: [".idea"],
};

/** Folder-name PATTERNS of the same kind (`*.egg-info`, `cmake-build-*`). */
const ECOSYSTEM_SKIP_PATTERNS: readonly RegExp[] = [/\.egg-info$/, /^cmake-build-/];

/**
 * Names that are ordinary source folders in other ecosystems (this repo's own `packages/`), skipped only when the
 * ecosystem's marker file sits in the SAME folder as the directory (`siblings` are that folder's entry names).
 */
export const MARKED_SKIP_DIRS: ReadonlyArray<{ ecosystem: string; names: readonly string[]; marker: (siblings: readonly string[]) => boolean }> = [
  { ecosystem: "dotnet-nuget", names: ["packages"], marker: (s) => s.some((n) => n === "packages.config" || n.endsWith(".sln")) },
  { ecosystem: "dotnet-build", names: ["bin", "obj"], marker: (s) => s.some((n) => n.endsWith(".sln") || n.endsWith(".csproj") || n.endsWith(".fsproj")) },
  { ecosystem: "python-env", names: ["env"], marker: (s) => s.some((n) => n === "pyproject.toml" || n === "requirements.txt" || n === "setup.py") },
  { ecosystem: "elixir-deps", names: ["deps"], marker: (s) => s.includes("mix.exs") },
  { ecosystem: "maven-gradle", names: ["target", "build"], marker: (s) => s.some((n) => n === "pom.xml" || n.startsWith("build.gradle")) },
  { ecosystem: "go", names: ["vendor"], marker: (s) => s.includes("go.mod") },
  { ecosystem: "php", names: ["vendor"], marker: (s) => s.includes("composer.json") },
  { ecosystem: "ruby", names: ["vendor"], marker: (s) => s.includes("Gemfile") },
  { ecosystem: "rust", names: ["target"], marker: (s) => s.includes("Cargo.toml") },
];

/** Whether a folder called `name`, in a folder whose entries are `siblings`, is a dependency/build folder by its ecosystem's marker file. */
export const isMarkedSkipDir = (name: string, siblings: readonly string[]): boolean =>
  MARKED_SKIP_DIRS.some((rule) => rule.names.includes(name) && rule.marker(siblings));

/** Build, dependency, VCS and cache OUTPUT directories: what a snapshot walk that must see every user-edited file still skips. */
export const OUTPUT_DIRS: ReadonlySet<string> = new Set([
  ...DEPENDENCY_AND_VCS_DIRS, ...Object.values(ECOSYSTEM_SKIP_DIRS).flat(),
]);

/** File suffixes no review walk lists: packaged archives and native binaries are never a source (a root that is no git work tree has no `.gitignore` to drop them). */
export const SKIPPED_FILE_SUFFIXES: readonly string[] = [".vsix", ".zip", ".tgz", ".exe", ".dll", ".node"];

/** Whether a file called `name` is a packaged/binary artifact no walk lists ({@link SKIPPED_FILE_SUFFIXES}). */
export const isSkippedFileName = (name: string): boolean => {
  const lower = name.toLowerCase();
  return SKIPPED_FILE_SUFFIXES.some((suffix) => lower.endsWith(suffix));
};

/** Whether `name` is a build/dependency/VCS output directory. */
export const isOutputDirName = (name: string): boolean => OUTPUT_DIRS.has(name);

/** {@link OUTPUT_DIRS} plus the directories not worth indexing (vendored code, target, IDE state). */
export const WORKSPACE_SKIP_DIRS: ReadonlySet<string> = new Set([...OUTPUT_DIRS, ...Object.values(NOT_INDEXED_DIRS).flat()]);

/**
 * Compiled-output names (.NET / Java `bin`, `obj`) that are ALSO real source folders in other
 * ecosystems (a JS package's `bin/` holds its CLI), so no walk skips them; only a CLASSIFIER
 * ("is this generated?", evidence sampling) treats them as generated, via {@link isGeneratedDirName}.
 */
const COMPILED_OUTPUT_DIRS: ReadonlySet<string> = new Set(["bin", "obj"]);

/** Whether a classifier (not a walk) reads a directory called `name` as generated or vendored: any {@link WORKSPACE_SKIP_DIRS} entry or a compiled-output folder. */
export const isGeneratedDirName = (name: string): boolean => WORKSPACE_SKIP_DIRS.has(name) || COMPILED_OUTPUT_DIRS.has(name);

/**
 * Whether a `/` or `\` separated `path` lies inside a directory `isSkipped` accepts (default: a
 * {@link WORKSPACE_SKIP_DIRS} name; pass {@link isOutputDirName} to skip only build output and
 * dependencies), at any depth. The last segment is the file, not a directory, so it is not
 * tested. Directory names are lower-cased first, like the import/evidence rules this replaced.
 */
export function isInSkippedDir(path: string, isSkipped: (dirName: string) => boolean = (name) => WORKSPACE_SKIP_DIRS.has(name)): boolean {
  const segments = path.split(/[\\/]+/);
  for (let i = 0; i < segments.length - 1; i++) if (isSkipped((segments[i] ?? "").toLowerCase())) return true;
  return false;
}

/** The one hidden directory an index walk still enters: CI workflows and issue templates are source worth indexing. */
const INDEXED_DOT_DIR = ".github";

/**
 * Hidden directories a FILE LISTING still shows (`list_files`), so an agent can edit workflows,
 * editor settings and tool config. Indexing and search skip them; listing does not.
 */
export const LIST_CONFIG_DOT_DIRS: ReadonlySet<string> = new Set([
  ".github", ".vscode", ".devcontainer", ".husky", ".changeset", ".claude", ".cursor",
]);


const VCS_METADATA_NAMES: ReadonlySet<string> = new Set(VCS_DIRS);

/** A version-control store's name (`.git`, `.hg`, `.svn`): never walked as a folder and never listed as a file (a `.git` FILE is a link to a store, not a source). */
export function isVcsMetadataName(name: string): boolean {
  return VCS_METADATA_NAMES.has(name);
}

/** Why a folder is left out of a review walk (reported, never silent). */
export type SkippedFolderReason = "nested-checkout" | "worktrees" | "local-state" | "vendored-src";

/** A folder a walk left out, root-relative, with the rule that left it out. */
export interface SkippedFolder {
  path: string;
  reason: SkippedFolderReason;
}

/** Directory-NAME rules no walk descends into: other tools' worktrees, `*.local` scratch/state, vendored `_*_src` trees. */
const SKIPPED_DIR_NAME_RULES: ReadonlyArray<readonly [RegExp, SkippedFolderReason]> = [
  [/^\.worktrees$/, "worktrees"],
  [/\.local$/, "local-state"],
  [/^_.+_src$/, "vendored-src"],
];

/** The rule that skips a directory called `name`, when one of the name rules does. */
export function skippedDirReason(name: string): SkippedFolderReason | undefined {
  return SKIPPED_DIR_NAME_RULES.find(([re]) => re.test(name))?.[1];
}

/** Whether a walk skips a directory called `name`: in `skipDirs` (default {@link WORKSPACE_SKIP_DIRS}) or matching a name rule. */
export function isSkippedDirName(name: string, skipDirs: ReadonlySet<string> = WORKSPACE_SKIP_DIRS): boolean {
  return skipDirs.has(name) || skippedDirReason(name) !== undefined || ECOSYSTEM_SKIP_PATTERNS.some((re) => re.test(name));
}

/** Whether an INDEX / SEARCH / ANALYSIS walk enters a directory called `name`: not skipped (by `skipDirs`, default {@link WORKSPACE_SKIP_DIRS}), and not a hidden directory other than `.github`. */
export function isIndexedDirName(name: string, skipDirs: ReadonlySet<string> = WORKSPACE_SKIP_DIRS): boolean {
  return !isSkippedDirName(name, skipDirs) && (!name.startsWith(".") || name === INDEXED_DOT_DIR);
}

/**
 * THE path-level test: whether a `/` or `\` separated `path` lies inside a dependency / build-output / VCS / tool-cache folder, at any
 * depth (the last segment is the file and is not tested). Every directory segment goes through {@link isSkippedDirName}
 * (so the ecosystem names and patterns). A marker-conditioned name (`packages`, `bin`, `vendor`, …) counts only when `siblingsOf(dir)`
 * (`dir` = the segment's parent folder, "" = the root) returns that folder's entry names and the ecosystem's marker is among them: with
 * no sibling information it is NOT skipped, so a source folder called `packages` stays visible.
 */
export function isDependencyOrBuildPath(
  path: string,
  siblingsOf?: (dir: string) => readonly string[] | undefined,
  /** Directory names skipped; default {@link WORKSPACE_SKIP_DIRS} (a host's own set may extend it). */
  skipDirs: ReadonlySet<string> = WORKSPACE_SKIP_DIRS,
): boolean {
  const segments = path.split(/[\\/]+/).filter((segment) => segment !== "");
  for (let i = 0; i < segments.length - 1; i++) {
    const name = segments[i] ?? "";
    if (isSkippedDirName(name, skipDirs) || isVcsMetadataName(name)) return true;
    const siblings = siblingsOf?.(segments.slice(0, i).join("/"));
    if (siblings && isMarkedSkipDir(name, siblings)) return true;
  }
  return false;
}

/** Whether a FILE LISTING (`list_files`) enters a directory called `name`: not skipped, and not a hidden directory outside {@link LIST_CONFIG_DOT_DIRS}. */
export function isListedDirName(name: string): boolean {
  return !isSkippedDirName(name) && (!name.startsWith(".") || LIST_CONFIG_DOT_DIRS.has(name));
}
