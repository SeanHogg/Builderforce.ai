/**
 * A tiny, dependency-free glob matcher shared by every capability provider's
 * list_files so "find a file by name" behaves identically on the cloud Worker,
 * the Container, the on-prem Node agent, and the VS Code editor -- one matcher,
 * not four hand-rolled ones.
 *
 * Semantics (deliberately small, tuned for file discovery):
 *   - a single star matches any run of characters except a slash
 *   - a double star matches any run of characters INCLUDING slashes (crosses dirs)
 *   - `**` followed by a slash may also match ZERO directories, so "src/**\/*.ts"
 *     finds "src/index.ts" as well as "src/a/b.ts" -- the semantics minimatch, bash
 *     globstar, ripgrep --glob and VS Code all use, and the one list_files' own tool
 *     description advertises. Compiling the slash literally would force at least one
 *     intermediate directory and silently hide every file sitting directly in the
 *     scoped dir, which the zero-match note then reports as "no such file".
 *   - a question mark matches a single character except a slash
 *   - matching is CASE-INSENSITIVE, so "Roadmap.md" finds "ROADMAP.md"
 *   - a pattern with NO slash matches the BASENAME anywhere in the tree, so the
 *     bare name "ROADMAP.md" finds "docs/ROADMAP.md" without writing a leading
 *     double-star. A pattern that contains a slash is anchored to the full path.
 */

/** Regex metacharacters (other than the glob operators handled below) that must be
 *  escaped when a literal glob character is spliced into the compiled RegExp. */
const REGEX_SPECIALS = new Set([".", "+", "^", "$", "{", "}", "(", ")", "|", "[", "]", "\\", "/"]);

/** How {@link globToRegExp} compiles; every option defaults to the file-discovery semantics above. */
export interface GlobToRegExpOptions {
  /** Match case exactly (default false: case-insensitive). Directory globs such as pnpm's `packages:` want true. */
  caseSensitive?: boolean;
  /**
   * A trailing `/**` also matches the directory itself, as pnpm/minimatch read it (`vendor/**` ⊇ `vendor`). Default
   * false: `src/**` needs something under `src/`.
   */
  trailingGlobstarMatchesDir?: boolean;
}

/**
 * Compile a glob to an anchored RegExp (case-insensitive unless `options.caseSensitive`) that cannot backtrack
 * catastrophically: a run of three or more stars is the same as `**`, repeated `**\/` segments are one, and adjacent
 * wildcard tokens collapse into the widest of them (`.*.*` → `.*`, `[^/]*[^/]*` → `[^/]*`, `.*[^/]*` → `.*`). A
 * pattern of N adjacent stars therefore compiles to ONE `.*`, never N nested ones (which backtrack exponentially on a
 * non-matching path).
 */
export function globToRegExp(pattern: string, options: GlobToRegExpOptions = {}): RegExp {
  pattern = pattern.replace(/\*{3,}/g, "**").replace(/(?:\*\*\/){2,}/g, "**/");
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]!;
    if (c === "*") {
      if (pattern[i + 1] === "*") {
        // `**/` is ONE token spanning "any number of directories, including none".
        // Consume the trailing slash with it so the slash is optional too.
        if (pattern[i + 2] === "/") {
          re += "(?:.*/)?";
          i += 2;
        } else if (options.trailingGlobstarMatchesDir && i + 2 === pattern.length && re.endsWith("\\/")) {
          // `dir/**` → `dir` itself or anything below it.
          re = re.slice(0, -2) + "(?:/.*)?";
          i++;
        } else {
          re += ".*"; // trailing/mid-segment double star -- cross directory boundaries
          i++;
        }
      } else {
        re += "[^/]*"; // single star -- within a path segment
      }
    } else if (c === "?") {
      re += "[^/]";
    } else {
      re += REGEX_SPECIALS.has(c) ? "\\" + c : c; // escape regex specials
    }
  }
  return new RegExp("^" + collapseWildcards(re) + "$", options.caseSensitive ? "" : "i");
}

/** Adjacent compiled wildcards → the widest one, repeatedly (`[^/]*` ⊂ `.*`); see {@link globToRegExp}. */
function collapseWildcards(re: string): string {
  let prev: string;
  do {
    prev = re;
    re = re.replace(/(?:\.\*|\[\^\/\]\*)(?:\.\*|\[\^\/\]\*)+/g, (run) => (run.includes(".*") ? ".*" : "[^/]*"));
  } while (re !== prev);
  return re;
}

/**
 * Does a repo-relative POSIX path (a/b/c.ts) match the glob? A slash-free pattern
 * is tested against the basename so a bare filename finds it at any depth.
 */
export function matchGlob(pathPosix: string, pattern: string): boolean {
  return globMatcher(pattern)(pathPosix);
}

/**
 * {@link matchGlob} compiled once: the predicate to run over many paths (a scan of every tracked file), where
 * recompiling the pattern per path would dominate the cost. Same semantics, including the basename rule. One
 * parameter, so `patterns.map(globMatcher)` stays safe; {@link globMatcherWith} takes compile options.
 */
export function globMatcher(pattern: string): (pathPosix: string) => boolean {
  return globMatcherWith(pattern, {});
}

/** {@link globMatcher} with {@link globToRegExp} options (a case-sensitive matcher tells `use*.ts` from `User.ts`). */
export function globMatcherWith(pattern: string, options: GlobToRegExpOptions): (pathPosix: string) => boolean {
  const re = globToRegExp(pattern, options);
  if (!pattern.includes("/")) return (pathPosix) => re.test(pathPosix.slice(pathPosix.lastIndexOf("/") + 1));
  return (pathPosix) => re.test(pathPosix);
}

/** Filter a list of repo-relative paths to those matching the pattern. */
export function filterByGlob(paths: readonly string[], pattern: string): string[] {
  return paths.filter(globMatcher(pattern));
}

/**
 * Does a repo-relative POSIX path match the glob RELATIVE TO the scope dir
 * `list_files` was given?
 *
 * A glob is naturally written relative to the folder you asked about — scope
 * `frontend/src/lib` and ask for `**\/*.test.ts` — but every provider filtered the
 * repo-root-relative path instead, so that glob silently matched nothing and the
 * tool's own zero-match note then told the model the files did not exist (223
 * `frontend/src/lib/**\/*.test.ts` files, reported as 0). This resolves the pattern
 * against the path both ways:
 *
 *   - as written (repo-root anchored) — so a root-relative pattern still works, and
 *   - relative to the scope dir — so a scope-relative pattern works.
 *
 * A slash-free pattern keeps the basename-anywhere rule (it matches inside the
 * scope at any depth), and a path outside the scope never matches.
 */
export function matchGlobInScope(pathPosix: string, pattern: string, scopeDir: string | null | undefined): boolean {
  return globMatcherInScope(pattern, scopeDir)(pathPosix);
}

/** Compile once per listing, sharing the same matcher for root and scope-relative paths. */
export function globMatcherInScope(pattern: string, scopeDir?: string | null): (path: string) => boolean {
  const matches = globMatcher(pattern);
  const scope = normalizeScopeDir(scopeDir);
  if (!scope) return path => matches(toPosixPath(path));
  return path => {
    const p = toPosixPath(path);
    return isUnderScopeDir(p, scope) && (matches(p) || matches(p.slice(scope.length + 1)));
  };
}

/** `filterByGlob`, scoped: see {@link matchGlobInScope}. */
export function filterByGlobInScope(
  paths: readonly string[],
  pattern: string,
  scopeDir: string | null | undefined,
): string[] {
  return paths.filter(globMatcherInScope(pattern, scopeDir));
}

/** Code-unit order of two paths (or names): the same in every host and locale, never `localeCompare`. ONE order for every index that sorts paths. */
export function comparePaths(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** THE separator rule: back-slashes become forward slashes and nothing else changes (no trim, no `..`, no case). */
export function toPosixPath(p: string): string {
  return p.replace(/\\/g, "/");
}

/** Drop any leading `./` (or `.//`) segments: `./a`, `././a` and `a` are one path. The caller has already settled the separators ({@link toPosixPath}). */
export function stripLeadingDotSlash(p: string): string {
  return p.replace(/^(?:\.\/+)+/, "");
}

/**
 * A model- or user-supplied repo path as one comparable key: trimmed, forward slashes ({@link toPosixPath}), no
 * leading `./`. ONE definition for every gate that matches paths a run read, wrote or was asked about.
 */
export function normalizeRelPath(value: string): string {
  return stripLeadingDotSlash(toPosixPath(value.trim()));
}

/** {@link normalizeRelPath} for a directory-or-file key: the trailing `/` is dropped too (`src/` and `src` are one key). */
export function normalizeRelPathKey(value: string): string {
  return normalizeRelPath(value).replace(/\/+$/, "");
}

/**
 * A stored repo path as one map/compare key: forward slashes ({@link toPosixPath}), ONE leading `./` or `/` run dropped
 * (`./a`, `/a`, `//a` → `a`), and trailing slashes dropped (`a/` → `a`). No trim, no `..` folding, no case change, and
 * only one leading `./` (unlike {@link normalizeRelPath}, which trims and drops every `./`). ONE definition for the
 * knowledge index's root-relative keys instead of a hand-written regex chain per file.
 */
export function toRepoKey(p: string): string {
  return toPosixPath(p).replace(/^\.?\/+/, "").replace(/\/+$/, "");
}

/**
 * Normalize a `path` scope argument (the `search_code` / `list_files` subdirectory
 * filter) to a clean repo-relative POSIX dir: back-slashes → forward, strip a leading
 * `./` and any surrounding slashes. `"./src/board/"` and `"src\\board"` both become
 * `"src/board"`; a blank/absent scope becomes `""` (no scope). ONE definition so every
 * capability provider (cloud GitHub-API, on-prem ripgrep, editor walk) normalizes a
 * scope identically instead of re-hand-rolling the same regex.
 */
export function normalizeScopeDir(raw: string | null | undefined): string {
  return toPosixPath(raw ?? "").trim().replace(/^\.\/+/, "").replace(/^\/+|\/+$/g, "");
}

/**
 * Is a repo-relative POSIX path inside a normalized scope dir? True for the dir itself
 * and anything beneath it (`src/board` ⊇ `src/board`, `src/board/x.ts`), false for a
 * sibling that merely shares a prefix (`src/boardroom`). An empty scope matches every
 * path (no scope). Shared prefix-match so provider scope-filtering can't drift.
 */
export function isUnderScopeDir(pathPosix: string, scopeDir: string): boolean {
  if (!scopeDir) return true;
  const p = toPosixPath(pathPosix);
  return p === scopeDir || p.startsWith(`${scopeDir}/`);
}

export interface CappedPathSelection {
  paths: string[];
  /** True when the cap dropped matches, or the source listing itself was incomplete. */
  truncated: boolean;
}

/**
 * Apply a scope-aware glob BEFORE a size cap.
 *
 * Cloud `list_files` used to slice the provider tree to 400 paths and only then
 * filter. A match sitting past that slice disappeared, and the zero-match note
 * then reported a real file as missing. Filter first so the cap counts matches.
 * `sourceTruncated` means the input list itself was cut off (GitHub `truncated`,
 * an R2 page left unread) — an empty result is then not proof of absence.
 */
export function selectPathsWithinCap(
  paths: readonly string[],
  opts: {
    glob?: string | null;
    scopeDir?: string | null;
    cap: number;
    sourceTruncated?: boolean;
  },
): CappedPathSelection {
  const glob = opts.glob?.trim() ? opts.glob.trim() : undefined;
  const matched = glob ? filterByGlobInScope(paths, glob, opts.scopeDir) : [...paths];
  const overCap = matched.length > opts.cap;
  return {
    paths: overCap ? matched.slice(0, opts.cap) : matched,
    truncated: overCap || opts.sourceTruncated === true,
  };
}

/**
 * What to tell the model when a glob matched nothing.
 *
 * A zero-match glob is proof of absence only when the walk covered the tree.
 * A truncated empty result means the search stopped early — never "no such file".
 */
export function emptyGlobListingNote(
  glob: string,
  scopeDir: string | null | undefined,
  truncated: boolean,
): string {
  const scope = normalizeScopeDir(scopeDir);
  const base = `No file matches glob "${glob}"${scope ? ` under "${scope}"` : ""}.`;
  if (truncated) {
    return `${base} This is NOT proof the file does not exist: the search was cut off before the tree was fully scanned, so this only means "not among the paths scanned so far". Narrow \`path\` to a smaller folder and re-run, or use \`search_code\`/\`find_symbol\` for a specific name, before concluding anything is missing.`;
  }
  return `${base} Try a broader pattern (e.g. "*${glob.replace(/[*?/]/g, "")}*"), or list_files without a glob to see the tree. 0 matches means no such file exists in the paths scanned — do not claim one is missing without trying a broader glob first.`;
}

/** Literal directory prefix a slash-anchored glob must sit under, or null when the
 *  pattern can match anywhere (no slash, or it starts with a glob metacharacter).
 *  `frontend/src/lib/**\/*.test.ts` → `frontend/src/lib/`. */
function literalGlobDirPrefix(pattern: string): string | null {
  const p = toPosixPath(pattern);
  if (!p.includes("/")) return null;
  const meta = p.search(/[*?\[]/);
  if (meta === 0) return null;
  const head = meta < 0 ? p : p.slice(0, meta);
  const slash = head.lastIndexOf("/");
  if (slash < 0) return null;
  return head.slice(0, slash + 1);
}

function prefixCanReach(dir: string, prefix: string): boolean {
  if (dir === "") return true;
  const dirSlash = `${dir}/`;
  return prefix.startsWith(dirSlash) || dirSlash.startsWith(prefix);
}

/**
 * Whether a directory walk should descend into `dirPosix`.
 *
 * A glob is applied during the walk so the file cap counts matches, but that
 * still visits every directory. Pruning directories the pattern cannot reach
 * keeps a `frontend/src/lib/**\/*.test.ts` search from exhausting its budget
 * inside unrelated trees — and from reporting a truncated miss for a file that
 * was simply never visited. A slash-free pattern, or one that starts with a
 * glob metacharacter, does not prune. A scope-relative pattern is also read
 * under `scopeDir`, so `{ path: "frontend/src", glob: "lib/**\/*.ts" }` still
 * descends into `frontend/src/lib`.
 */
export function dirMayContainGlobMatch(dirPosix: string, pattern: string, scopeDir?: string | null): boolean {
  return globDirectoryFilter(pattern, scopeDir)(dirPosix);
}

/** Precompute both possible prefixes before walking the directory tree. */
export function globDirectoryFilter(pattern: string, scopeDir?: string | null): (dir: string) => boolean {
  const scope = normalizeScopeDir(scopeDir);
  const prefix = literalGlobDirPrefix(pattern);
  const scopePrefix = scope && `${scope}/`;
  const relative = scopePrefix && prefix ? scopePrefix + prefix : null;
  return path => {
    const dir = normalizeScopeDir(path);
    if (scopePrefix && !prefixCanReach(dir, scopePrefix)) return false;
    return prefix === null || prefixCanReach(dir, prefix) || (relative !== null && prefixCanReach(dir, relative));
  };
}
