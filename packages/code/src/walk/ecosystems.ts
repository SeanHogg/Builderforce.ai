/**
 * ecosystems.ts — THE ecosystem registry: which files identify a package of each ecosystem, which detector languages its
 * packages hold, and which ordinary-looking folders are its dependency / build output beside those files. Every list of
 * manifests derives from these rows: the duplicate detector's scopes (run-delta `duplicateScope.ts`), the marked skip
 * folders ({@link import("./skipDirs.js").MARKED_SKIP_DIRS}), the knowledge view's systems and modules, and the editor's
 * codebase scan. Pure data plus small derived readers; no I/O.
 */

/** A file-name test: an exact file name, or a pattern over the name. */
export type FileNameRule = string | RegExp;

/** Folder names skipped only when one of `besides` (default: the ecosystem's own identifying files) sits in the same folder. */
export interface MarkedSkipRule {
  names: readonly string[];
  besides?: readonly FileNameRule[];
}

export interface Ecosystem {
  ecosystem: string;
  /** Exact manifest file names: a folder holding one is a package of this ecosystem. */
  manifests: readonly string[];
  /** A manifest matched by name pattern (`*.csproj`, any letter case). */
  manifestPattern?: RegExp;
  /** The same pattern manifest as a git pathspec glob (`*.csproj`): what a git listing of the manifests asks for. */
  manifestGlob?: string;
  /** Extra files that identify the ecosystem (for skip rules and listings) but make no package scope. */
  markers?: readonly FileNameRule[];
  /** The duplicate-detector language ids its packages hold. */
  languages: readonly string[];
  /** Folder names that are this ecosystem's dependency / build output only beside its files. */
  skipDirs?: readonly MarkedSkipRule[];
  /** The manifests whose content declares a project name (in precedence order across rows). */
  projectManifests?: readonly string[];
  /** A sub-manifest does not split the project (CMake / Meson): a file belongs to the OUTERMOST manifest folder above it. */
  outermost?: true;
  /** `false`: a config file, not a package (it never makes a scope). */
  scope?: false;
}

/** .NET project and solution files by suffix, in any letter case (`App.CSPROJ` is the same project). */
const CSPROJ = /\.csproj$/i;
const FSPROJ = /\.fsproj$/i;
const SLN = /\.sln$/i;

export const ECOSYSTEMS: readonly Ecosystem[] = [
  { ecosystem: "npm", manifests: ["package.json"], languages: ["js"], projectManifests: ["package.json"] },
  { ecosystem: "cargo", manifests: ["Cargo.toml"], languages: ["rust"], skipDirs: [{ names: ["target"] }], projectManifests: ["Cargo.toml"] },
  {
    ecosystem: "python", manifests: ["pyproject.toml", "setup.py"], markers: ["requirements.txt"], languages: ["python"],
    skipDirs: [{ names: ["env"] }], projectManifests: ["pyproject.toml"],
  },
  { ecosystem: "go", manifests: ["go.mod"], languages: ["go"], skipDirs: [{ names: ["vendor"] }], projectManifests: ["go.mod"] },
  { ecosystem: "maven", manifests: ["pom.xml"], languages: ["java", "kotlin"], skipDirs: [{ names: ["target", "build"] }] },
  {
    // `target` too (a Gradle build may write it, as the combined Maven/Gradle rule skipped), beside any `build.gradle*` file.
    ecosystem: "gradle", manifests: ["build.gradle", "build.gradle.kts"], languages: ["java", "kotlin"],
    skipDirs: [{ names: ["build", "target"], besides: [/^build\.gradle/] }],
  },
  {
    ecosystem: "dotnet", manifests: [], manifestPattern: CSPROJ, manifestGlob: "*.csproj", markers: [SLN, FSPROJ, "packages.config"], languages: ["c_sharp"],
    skipDirs: [
      { names: ["packages"], besides: ["packages.config", SLN] },
      { names: ["bin", "obj"], besides: [SLN, CSPROJ, FSPROJ] },
    ],
  },
  { ecosystem: "composer", manifests: ["composer.json"], languages: ["php"], skipDirs: [{ names: ["vendor"] }] },
  { ecosystem: "bundler", manifests: ["Gemfile"], languages: ["ruby"], skipDirs: [{ names: ["vendor"] }] },
  { ecosystem: "swiftpm", manifests: ["Package.swift"], languages: ["swift"] },
  { ecosystem: "cmake", manifests: ["CMakeLists.txt"], languages: ["c", "cpp"], outermost: true },
  { ecosystem: "meson", manifests: ["meson.build"], languages: ["c", "cpp"], outermost: true },
  { ecosystem: "elixir", manifests: [], markers: ["mix.exs"], languages: [], skipDirs: [{ names: ["deps"] }] },
  { ecosystem: "cloudflare", manifests: ["wrangler.toml"], languages: [], scope: false },
];

/** How a file name is compared: exactly (the default; a local walk), or in any letter case (`Package.JSON` from a hosted tree). */
export interface FileNameMatchOptions {
  caseInsensitive?: boolean;
}

const CASE_INSENSITIVE = new WeakMap<RegExp, RegExp>();
/** `rule` with the `i` flag (itself when it already has it), built once per rule. */
const caseInsensitiveOf = (rule: RegExp): RegExp => {
  if (rule.flags.includes("i")) return rule;
  let folded = CASE_INSENSITIVE.get(rule);
  if (!folded) CASE_INSENSITIVE.set(rule, (folded = new RegExp(rule.source, `${rule.flags}i`)));
  return folded;
};

/** Whether file `name` passes `rule` (in any letter case with `caseInsensitive`). */
export const matchesFileName = (rule: FileNameRule, name: string, options: FileNameMatchOptions = {}): boolean => {
  if (typeof rule !== "string") return (options.caseInsensitive ? caseInsensitiveOf(rule) : rule).test(name);
  return options.caseInsensitive ? rule.toLowerCase() === name.toLowerCase() : rule === name;
};

/** Whether `name` is one of `ecosystem`'s package manifests (by exact name or pattern). */
export const isManifestOf = (ecosystem: Ecosystem, name: string, options: FileNameMatchOptions = {}): boolean =>
  ecosystem.manifests.some((manifest) => matchesFileName(manifest, name, options))
  || (ecosystem.manifestPattern !== undefined && matchesFileName(ecosystem.manifestPattern, name, options));

/** Every file rule that identifies `ecosystem`: its manifests, its manifest pattern and its markers. */
export const identifyingFilesOf = (ecosystem: Ecosystem): readonly FileNameRule[] => [
  ...ecosystem.manifests, ...(ecosystem.manifestPattern ? [ecosystem.manifestPattern] : []), ...(ecosystem.markers ?? []),
];

/** Whether `name` identifies any ecosystem (a manifest, a manifest pattern or a marker): what a codebase scan lists. */
export const isEcosystemFileName = (name: string, options: FileNameMatchOptions = {}): boolean =>
  ECOSYSTEMS.some((ecosystem) => identifyingFilesOf(ecosystem).some((rule) => matchesFileName(rule, name, options)));

/** The ecosystems whose manifests make a package scope. */
export const SCOPE_ECOSYSTEMS: readonly Ecosystem[] = ECOSYSTEMS.filter((e) => e.scope !== false && (e.manifests.length > 0 || e.manifestPattern !== undefined));

/** The exact file names of every scope manifest (pattern manifests, `*.csproj`, are in {@link SCOPE_MANIFEST_PATTERNS}). */
export const SCOPE_MANIFEST_NAMES: readonly string[] = SCOPE_ECOSYSTEMS.flatMap((e) => e.manifests);

/** The name patterns of scope manifests (`*.csproj`). */
export const SCOPE_MANIFEST_PATTERNS: readonly RegExp[] = SCOPE_ECOSYSTEMS.flatMap((e) => (e.manifestPattern ? [e.manifestPattern] : []));

/**
 * The git pathspec globs of the pattern scope manifests (`*.csproj`): with {@link SCOPE_MANIFEST_NAMES}, every manifest a git
 * listing asks for (`scripts/lib/targetRepo.mjs` `manifestPathspecs`).
 */
export const SCOPE_MANIFEST_GLOBS: readonly string[] = SCOPE_ECOSYSTEMS.flatMap((e) => (e.manifestGlob ? [e.manifestGlob] : []));

/** The scope ecosystems file `name` is a manifest of (empty when it is none). */
export const scopeEcosystemsOfManifest = (name: string, options: FileNameMatchOptions = {}): readonly Ecosystem[] =>
  SCOPE_ECOSYSTEMS.filter((e) => isManifestOf(e, name, options));

/** Whether file `name` is a scope manifest of any ecosystem. */
export const isScopeManifestName = (name: string, options: FileNameMatchOptions = {}): boolean => scopeEcosystemsOfManifest(name, options).length > 0;

/** The manifests whose content names a project, in precedence order (`package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`). */
export const PROJECT_MANIFEST_NAMES: readonly string[] = ECOSYSTEMS.flatMap((e) => e.projectManifests ?? []);
