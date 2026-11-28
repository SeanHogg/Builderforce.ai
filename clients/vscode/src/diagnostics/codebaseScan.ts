import * as vscode from "vscode";
import * as fs from "fs/promises";
import * as path from "path";
import * as crypto from "crypto";
import { gitIgnoredMatcher } from "@builderforce/agent-tools/node-git-ignore";
import { isIndexedDirName } from "@seanhogg/builderforce-code/walk";
import { walkWorkspace } from "@builderforce/agent-tools/workspace";
import { nodeWorkspaceFs } from "@builderforce/agent-tools/node-workspace";
import { hostLog } from "../host/hostLog";
import { routeComplete, type ModelRoute } from "../models/modelRouting";
import { HOST_EXTRA_SKIP_DIRS } from "../workspace/hostSkipDirs";

// Sibling checkout that sits beside the product tree when the parent folder is
// opened. It is not this repo, and its manifests were landing in the map as if they
// were sub-projects. (Vendored `_*_src` trees are covered by the shared policy.)
const MANIFEST_FILES = new Set([
  "package.json", "pyproject.toml", "requirements.txt", "Cargo.toml", "go.mod",
  "pom.xml", "build.gradle", "Gemfile", "composer.json", "wrangler.toml",
]);
const MAX_DIRS = 3000;
const MAX_DEPTH = 6;
const MAX_ROOT_FILES = 200;
/** Whole-file hash ceiling. Larger files contribute a prefix hash plus size. */
const FULL_CONTENT_HASH_MAX = 1024 * 1024;
const CONTENT_HASH_PREFIX = 256 * 1024;

export interface ScanData {
  dirs: string[];
  manifests: string[];
  /**
   * A content fingerprint of every file the walk saw, not just names. A
   * name-only token (or one that only stamps manifests and the workspace
   * root) survives a nested edit that keeps the name, the size and the
   * extension histogram, so the cached overview outlives the file it
   * describes. The stamp is a hash of file bytes, so a same-size rewrite
   * that also preserves mtime still misses the cache.
   */
  contentStamp: string;
  /** Notable shallow files: every file at the workspace root plus docs (*.md) one
   *  level down. Gives the grounding map an actual FILE index so a root-level doc
   *  (ROADMAP.md, README, a PRD) is discoverable — without it the model can wrongly
   *  conclude a file it was asked about does not exist. */
  rootFiles: string[];
  extCounts: Map<string, number>;
  fileCount: number;
  truncated: boolean;
}

interface ScanCache {
  versionToken: string;
  grounding: string;
  /** The model-written overview on its own, so a cache hit can still hand it to the digest. */
  overview?: string;
  /** Whether the optional overview ran (PRD 41 A4): `skipped` with a reason when no model route could serve it. */
  overviewStatus?: OverviewStatus;
  generatedAt: string;
}

/** The overview section's state. The deterministic map never depends on it. */
export type OverviewStatus = { status: "written" } | { status: "skipped"; reason: "no-model-route" | "call-failed" };

/** What a scan hands its callers: the prompt grounding, plus the raw digest facts are built from. */
export interface ScanResult {
  grounding: string;
  /** Workspace-relative manifest paths — where the sub-projects are. */
  manifests: string[];
  overview: string;
  overviewStatus?: OverviewStatus;
}

function isManifest(name: string): boolean {
  return MANIFEST_FILES.has(name) || name.endsWith(".csproj") || name.endsWith(".sln");
}

/**
 * Hash of the file's bytes, plus its size so a change past the prefix window
 * on a huge file still misses the cache. Never throws.
 */
async function stampFileContent(abs: string, rel: string): Promise<string | undefined> {
  let fh: fs.FileHandle | undefined;
  try {
    fh = await fs.open(abs, "r");
    const st = await fh.stat();
    if (!st.isFile()) return undefined;
    const n = st.size <= FULL_CONTENT_HASH_MAX ? st.size : Math.min(st.size, CONTENT_HASH_PREFIX);
    const buf = Buffer.alloc(n);
    if (n > 0) await fh.read(buf, 0, n, 0);
    const digest = crypto.createHash("sha256").update(buf).digest("hex");
    return `${rel}:${st.size}:${digest}`;
  } catch {
    return undefined;
  } finally {
    await fh?.close();
  }
}

/** Files fingerprinted at once: bounded so a big tree cannot exhaust file handles. */
const STAMP_CONCURRENCY = 64;

/** Depth-first, name order within a folder: the order the map's file lists have always been built in. */
function depthFirstCompare(a: string, b: string): number {
  const x = a.split("/");
  const y = b.split("/");
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] !== y[i]) return x[i]! < y[i]! ? -1 : 1;
  }
  return x.length - y.length;
}

export async function scanTree(root: string): Promise<ScanData> {
  const manifests: string[] = [];
  const rootFiles: string[] = [];
  const extCounts = new Map<string, number>();
  // The map lands in `.builderforce/`, which teams commit — a gitignored path never goes in it.
  const isIgnored = await gitIgnoredMatcher(root);
  const report = (dir: string, error: unknown): void =>
    hostLog(`[codebase-scan] cannot list ${dir || "."}: ${error instanceof Error ? error.message : String(error)}`);

  let found: { paths: string[]; dirs: string[]; truncated: boolean };
  try {
    found = await walkWorkspace(nodeWorkspaceFs(root), {
      start: "",
      unbounded: true,
      // Folders up to MAX_DEPTH + 1 segments are named; files are kept down to that same depth.
      maxDepth: MAX_DEPTH + 1,
      maxDirs: MAX_DIRS + 1,
      dirFilter: (name, rel) => isIndexedDirName(name) && !HOST_EXTRA_SKIP_DIRS.has(name) && !isIgnored(rel),
      fileFilter: (rel) => rel.split("/").length <= MAX_DEPTH + 1 && !isIgnored(rel),
      onError: report,
    });
  } catch (error) {
    report("", error);
    return { dirs: [], manifests, rootFiles, contentStamp: crypto.createHash("sha256").update("").digest("hex").slice(0, 32), extCounts, fileCount: 0, truncated: false };
  }

  const files = found.paths.sort(depthFirstCompare);
  for (const rel of files) {
    const name = rel.slice(rel.lastIndexOf("/") + 1);
    const ext = path.extname(name).toLowerCase() || "(none)";
    extCounts.set(ext, (extCounts.get(ext) ?? 0) + 1);
    if (isManifest(name)) manifests.push(rel);
    // Index every root file, plus docs (*.md) one level down, so top-level
    // documents are named in the map (not just counted).
    const depth = rel.split("/").length - 1;
    if (rootFiles.length < MAX_ROOT_FILES && (depth === 0 || (depth === 1 && ext === ".md"))) rootFiles.push(rel);
  }

  // Fingerprint every walked file, including nested sources. A rewrite
  // that keeps the name and the length changes neither the name list nor
  // the counts, and a stamp limited to manifests and the workspace root
  // misses exactly that edit — the cache then serves a map of a file
  // that no longer says what the map claims.
  const contentParts: string[] = [];
  for (let i = 0; i < files.length; i += STAMP_CONCURRENCY) {
    const stamps = await Promise.all(files.slice(i, i + STAMP_CONCURRENCY).map((rel) => stampFileContent(path.join(root, ...rel.split("/")), rel)));
    for (const s of stamps) if (s) contentParts.push(s);
  }
  const contentStamp = crypto.createHash("sha256").update(contentParts.sort().join("\n")).digest("hex").slice(0, 32);
  return { dirs: found.dirs, manifests, rootFiles, contentStamp, extCounts, fileCount: files.length, truncated: found.truncated };
}

/**
 * Version token for the workspace-map cache.
 *
 * A NAME-ONLY token went stale the moment anyone edited a file's contents: the
 * structure was identical, so the cached overview survived an edit that
 * invalidated it and the agent was grounded on a map of a repo that no longer
 * existed. Counts and extension histograms miss a same-size nested edit too.
 * The token folds in {@link ScanData.contentStamp} — a hash of every walked
 * file's bytes — so that edit misses the cache even when size and mtime do not.
 */
function computeToken(data: ScanData): string {
  const h = crypto.createHash("sha256");
  for (const d of [...data.dirs].sort()) h.update(`d:${d}\n`);
  for (const m of [...data.manifests].sort()) h.update(`m:${m}\n`);
  for (const f of [...data.rootFiles].sort()) h.update(`f:${f}\n`);
  h.update(`c:${data.contentStamp}\n`);
  h.update(`n:${data.fileCount}\n`);
  for (const [ext, count] of [...data.extCounts.entries()].sort()) h.update(`e:${ext}:${count}\n`);
  h.update(`t:${data.truncated}\n`);
  return h.digest("hex").slice(0, 32);
}

function topExts(extCounts: Map<string, number>, n = 10): string {
  return [...extCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([e, c]) => `${e}:${c}`)
    .join(", ");
}

/** Indented tree from a flat list of relative dir paths, bounded by depth + line count. */
function renderTree(dirs: string[], maxDepth: number, maxLines: number): string {
  // Sort by path SEGMENTS, not the raw string: "-" sorts before "/", so a plain sort puts
  // `docs-site` between `docs` and `docs/api`, and the indented tree then draws `api/`
  // under `docs-site/`. A "\0" separator sorts below every name character.
  const segmentKey = (d: string) => d.split("/").join("\0");
  const shown = dirs
    .filter((d) => d.split("/").length <= maxDepth)
    .sort((a, b) => (segmentKey(a) < segmentKey(b) ? -1 : segmentKey(a) > segmentKey(b) ? 1 : 0))
    .slice(0, maxLines);
  const lines = shown.map((d) => {
    const parts = d.split("/");
    return `${"  ".repeat(parts.length - 1)}${parts[parts.length - 1]}/`;
  });
  if (dirs.length > shown.length) lines.push(`… (${dirs.length - shown.length} more directories)`);
  return lines.join("\n");
}

function renderMap(
  data: ScanData,
  root: string,
  opts: { treeDepth: number; treeLines: number; maxManifests: number; maxRootFiles: number },
): string {
  const out: string[] = [];
  out.push(`Workspace: ${path.basename(root)}`);
  out.push(`Files: ${data.fileCount}${data.truncated ? "+" : ""} · Top file types: ${topExts(data.extCounts)}`);
  if (data.manifests.length) {
    out.push("");
    out.push("Sub-projects (each directory below contains a manifest — this is where distinct apps/packages live):");
    for (const m of [...data.manifests].sort().slice(0, opts.maxManifests)) {
      const dir = path.dirname(m);
      out.push(`- ${dir === "." ? "(root)" : dir}  [${path.basename(m)}]`);
    }
    if (data.manifests.length > opts.maxManifests) {
      out.push(`- … (${data.manifests.length - opts.maxManifests} more)`);
    }
  }
  if (data.rootFiles.length) {
    out.push("");
    out.push("Top-level files (name a file directly with read_file; use list_files with a `glob` to find others):");
    for (const f of [...data.rootFiles].sort().slice(0, opts.maxRootFiles)) {
      out.push(`- ${f}`);
    }
    if (data.rootFiles.length > opts.maxRootFiles) {
      out.push(`- … (${data.rootFiles.length - opts.maxRootFiles} more)`);
    }
  }
  out.push("");
  out.push("Directory tree:");
  out.push(renderTree(data.dirs, opts.treeDepth, opts.treeLines));
  return out.join("\n");
}

function buildContextYaml(data: ScanData, root: string): string {
  const langs = topExts(data.extCounts, 8);
  const subs = [...new Set(data.manifests.map((m) => path.dirname(m)))].sort().slice(0, 60);
  return [
    `project: ${path.basename(root)}`,
    `files: ${data.fileCount}${data.truncated ? "+" : ""}`,
    `languages: "${langs}"`,
    `subProjects:`,
    ...subs.map((s) => `  - ${s === "." ? "(root)" : s}`),
  ].join("\n");
}

/**
 * Scan + ground the workspace. Writes an on-prem-style `.builderforce/` directory
 * (context.yaml, project-map.md, architecture.md, memory/, README) and returns a COMPACT
 * grounding string (deterministic directory map + sub-project list + a short overview)
 * injected into the agent so it can locate files WITHOUT walking the tree. Read-through
 * cached by a structure version token; the expensive walk + one summary call only run on
 * a token miss or `force`.
 */
export async function scanCodebase(
  secrets: vscode.SecretStorage,
  root: string,
  route: ModelRoute | null,
  force = false,
): Promise<ScanResult> {
  const bfDir = path.join(root, ".builderforce");
  const cachePath = path.join(bfDir, "scan.json");

  const data = await scanTree(root);
  const versionToken = computeToken(data);

  if (!force) {
    try {
      const cached = JSON.parse(await fs.readFile(cachePath, "utf-8")) as ScanCache;
      if (cached.versionToken === versionToken && cached.grounding) {
        return { grounding: cached.grounding, manifests: data.manifests, overview: cached.overview ?? "", ...(cached.overviewStatus ? { overviewStatus: cached.overviewStatus } : {}) };
      }
    } catch {
      /* recompute */
    }
  }

  // Compact map = what we inject into the agent (token-bounded, high-signal).
  const compactMap = renderMap(data, root, { treeDepth: 3, treeLines: 200, maxManifests: 120, maxRootFiles: 60 });
  // Full map = written to disk for the human.
  const fullMap = renderMap(data, root, { treeDepth: MAX_DEPTH, treeLines: 2000, maxManifests: 400, maxRootFiles: MAX_ROOT_FILES });

  // Best-effort one-shot overview (skipped silently if the call fails, e.g. quota).
  // No route (nothing local to run it on, no key) ⇒ the overview is omitted and marked; the map is unaffected.
  let overview = "";
  let overviewStatus: OverviewStatus = { status: "skipped", reason: "no-model-route" };
  if (route) try {
    overview = await routeComplete(
      route,
      secrets,
      [
        {
          role: "system",
          content:
            "You summarize a codebase for an AI coding agent in <=100 words: what it is, the main languages/frameworks, and what each top sub-project is for. No preamble, plain prose.",
        },
        { role: "user", content: `Project map:\n\n${compactMap}` },
      ],
    );
    overviewStatus = overview.trim() ? { status: "written" } : { status: "skipped", reason: "call-failed" };
  } catch {
    /* grounding still works from the deterministic map */
    overviewStatus = { status: "skipped", reason: "call-failed" };
  }

  const grounding = [
    "## Project map",
    compactMap,
    overview.trim() ? `\n## Overview\n${overview.trim()}` : "",
  ]
    .join("\n")
    .slice(0, 8000);

  // Write the on-prem-style .builderforce/ structure.
  await fs.mkdir(path.join(bfDir, "memory"), { recursive: true });
  await fs.writeFile(path.join(bfDir, "context.yaml"), buildContextYaml(data, root) + "\n", "utf-8");
  await fs.writeFile(
    path.join(bfDir, "project-map.md"),
    `# Project map (auto-generated by BuilderForce)\n\n${fullMap}\n`,
    "utf-8",
  );
  await fs.writeFile(
    path.join(bfDir, "architecture.md"),
    `# Architecture (auto-generated by BuilderForce)\n\n${overview.trim() || "_Overview unavailable (offline or quota); see project-map.md for structure._"}\n`,
    "utf-8",
  );
  await fs.writeFile(
    path.join(bfDir, "README.md"),
    "# .builderforce\n\nWorkspace knowledge the BuilderForce agent uses for grounding:\n\n- `context.yaml` — detected languages + sub-projects\n- `project-map.md` — full directory map\n- `architecture.md` — overview summary\n- `memory/` — session knowledge appended over time\n- `scan.json` — scan cache (version-token keyed)\n\nSafe to commit or gitignore.\n\n## Team directives — commit these\n\nWritten by you, not the scan, and shared with everyone who opens the repository:\n\n- `rules.md` — standing instructions the agent follows on every task here\n- `hooks.json` — actions at lifecycle points of every run (`stop`, `preTool`, `postTool`, `runEnd`), e.g. `{ \"hooks\": [{ \"on\": \"stop\", \"prompt\": \"Update README.md and DONE.md with the work completed.\" }] }`. Commands need a one-time approval on each machine. Run **BuilderForce: Edit Workspace Hooks** to start one.\n",
    "utf-8",
  );
  await fs.writeFile(path.join(bfDir, "memory", ".gitkeep"), "", "utf-8");

  const cache: ScanCache = { versionToken, grounding, overview: overview.trim(), overviewStatus, generatedAt: new Date().toISOString() };
  await fs.writeFile(cachePath, JSON.stringify(cache, null, 2), "utf-8");
  return { grounding, manifests: data.manifests, overview: overview.trim(), overviewStatus };
}
