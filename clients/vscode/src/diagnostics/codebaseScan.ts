import type * as vscode from "vscode";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { createHash } from "node:crypto";
import type { PlanDetail } from "@seanhogg/builderforce-memory/knowledge";
import { hostLog } from "../host/hostLog";
import { ensureBuilderforceGitignore } from "../workspace/builderforceGitignore";
import { routeComplete, type ModelRoute } from "../models/modelRouting";
import { loadScanKnowledge, type ScanFactSummary } from "./codebaseScanKnowledge";

const MANIFEST_FILES = new Set([
  "package.json", "pyproject.toml", "requirements.txt", "Cargo.toml", "go.mod",
  "pom.xml", "build.gradle", "Gemfile", "composer.json", "wrangler.toml",
]);
const MAX_DIRS = 3000;
const MAX_DEPTH = 6;
const MAX_ROOT_FILES = 200;

interface ScanData {
  dirs: string[];
  manifests: string[];
  rootFiles: string[];
  extCounts: Map<string, number>;
  fileCount: number;
  truncated: boolean;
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

/** Project one canonical listing without reading any of the source files again. */
function scanData(plan: PlanDetail): ScanData {
  const files = [
    ...plan.files.map((entry) => entry.path),
    ...plan.plan.skipped.filter((entry) => entry.reason === "no-pack" || entry.reason === "too-large").map((entry) => entry.path),
  ].sort();
  const dirs = new Set<string>();
  const manifests: string[] = [];
  const rootFiles: string[] = [];
  const extCounts = new Map<string, number>();
  let fileCount = 0;
  let truncated = false;
  for (const file of files) {
    const parts = file.split("/");
    for (let depth = 1; depth < parts.length && depth <= MAX_DEPTH + 1; depth++) {
      const dir = parts.slice(0, depth).join("/");
      if (dirs.size < MAX_DIRS) dirs.add(dir);
      else if (!dirs.has(dir)) truncated = true;
    }
    if (parts.length > MAX_DEPTH + 1) continue;
    fileCount++;
    const name = parts[parts.length - 1]!;
    const ext = path.posix.extname(name).toLowerCase() || "(none)";
    extCounts.set(ext, (extCounts.get(ext) ?? 0) + 1);
    if (isManifest(name)) manifests.push(file);
    if (parts.length === 1 || (parts.length === 2 && ext === ".md")) rootFiles.push(file);
  }
  return { dirs: [...dirs], manifests, rootFiles, extCounts, fileCount, truncated };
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
      const dir = path.posix.dirname(m);
      out.push(`- ${dir === "." ? "(root)" : dir}  [${path.posix.basename(m)}]`);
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
  const subs = [...new Set(data.manifests.map((m) => path.posix.dirname(m)))].sort().slice(0, 60);
  return [
    `project: ${path.basename(root)}`,
    `files: ${data.fileCount}${data.truncated ? "+" : ""}`,
    `languages: "${langs}"`,
    `subProjects:`,
    ...subs.map((s) => `  - ${s === "." ? "(root)" : s}`),
  ].join("\n");
}

function formatFacts(facts: ScanFactSummary | undefined): string {
  if (!facts) return "";
  const lines = [`Indexed files: ${facts.indexedFiles}`];
  if (facts.findings !== undefined) lines.push(`Rule findings: ${facts.findings}`);
  return lines.join("\n");
}

/** Avoid waking workspace watchers when the projection is unchanged. */
async function writeProjection(file: string, contents: string): Promise<void> {
  if (await fs.readFile(file, "utf8").catch(() => undefined) !== contents) {
    await fs.writeFile(file, contents, "utf8");
  }
}

/**
 * Scan + ground the workspace. Writes an on-prem-style `.builderforce/` directory
 * (context.yaml, project-map.md, architecture.md, memory/, README) and returns a COMPACT
 * grounding string (deterministic directory map + sub-project list + a short overview)
 * injected into the agent. The local knowledge plan supplies the listing and content
 * digest. Only successful optional overview answers are cached.
 */
export async function scanCodebase(
  secrets: vscode.SecretStorage,
  root: string,
  route: ModelRoute | null,
  force = false,
): Promise<ScanResult> {
  const bfDir = path.join(root, ".builderforce");
  const { plan, facts, overview: cache } = await loadScanKnowledge(secrets, root);
  const data = scanData(plan);

  // Compact map = what we inject into the agent (token-bounded, high-signal).
  const compactMap = renderMap(data, root, { treeDepth: 3, treeLines: 200, maxManifests: 120, maxRootFiles: 60 });
  // Full map = written to disk for the human.
  const fullMap = renderMap(data, root, { treeDepth: MAX_DEPTH, treeLines: 2000, maxManifests: 400, maxRootFiles: MAX_ROOT_FILES });

  const factsSummary = formatFacts(facts);
  const input = [compactMap, factsSummary].filter(Boolean).join("\n\n");
  const digest = createHash("sha256").update(JSON.stringify([plan.plan.merkleRoot, input])).digest("hex");

  let overview = "";
  if (!force) {
    try {
      overview = cache.read(digest) ?? "";
    } catch (error) {
      hostLog(`[codebase-scan] overview cache read failed: ${String(error)}`);
    }
  }
  if (!overview && route) {
    try {
      overview = (await routeComplete(route, secrets, [
        {
          role: "system",
          content:
            "You summarize a codebase for an AI coding agent in <=100 words: what it is, the main languages/frameworks, and what each top sub-project is for. No preamble, plain prose.",
        },
        { role: "user", content: `Project map:\n\n${input}` },
      ])).trim();
    } catch {
      // The structure remains available when the optional model call fails.
    }
    if (overview) {
      try {
        cache.write(digest, overview);
      } catch (error) {
        hostLog(`[codebase-scan] overview cache write failed: ${String(error)}`);
      }
    }
  }
  const overviewStatus: OverviewStatus = overview
    ? { status: "written" }
    : { status: "skipped", reason: route ? "call-failed" : "no-model-route" };

  const grounding = [
    "## Project map",
    input,
    overview ? `\n## Overview\n${overview}` : "",
  ]
    .join("\n")
    .slice(0, 8000);

  // Write the on-prem-style .builderforce/ structure.
  // manifest.json is stamped by the scan run's per-scope upgrade port (workspaceScanRun) before this runs.
  await fs.mkdir(bfDir, { recursive: true });
  await ensureBuilderforceGitignore(bfDir);
  await writeProjection(path.join(bfDir, "context.yaml"), buildContextYaml(data, root) + "\n");
  await writeProjection(
    path.join(bfDir, "project-map.md"),
    `# Project map (auto-generated by BuilderForce)\n\n${fullMap}\n`,
  );
  await writeProjection(
    path.join(bfDir, "architecture.md"),
    `# Architecture (auto-generated by BuilderForce)\n\n${[overview, factsSummary].filter(Boolean).join("\n\n") || "_Overview unavailable (offline or quota); see project-map.md for structure._"}\n`,
  );
  await writeProjection(
    path.join(bfDir, "README.md"),
    "# .builderforce\n\nWorkspace knowledge the BuilderForce agent uses for grounding:\n\n- `context.yaml` — detected languages + sub-projects\n- `project-map.md` — full directory map\n- `architecture.md` — overview summary\n- `manifest.json` — the layout version of this folder and which entries are committed or machine-local\n- `memory/session/` — per-session notes and run stashes (machine-local, git-ignored)\n- `memory/long-term/` — one file per code area of what was learned and where the code is (committed, shared through git clone)\n\n## What is committed\n\nThe core files in this folder are committed and shared with everyone who clones the repository: `rules.md`, `rules/`, `hooks.json`, `design/`, `personas/`, `methodology/`, `context.yaml`, `project-map.md`, `architecture.md`, `README.md`, `builderforce.json`, `project.json`, `delta.json`, `partitions.json`, `ignore` and `notes/`.\n\nMachine-local output (caches, logs, diagnostics, indexes, traces, sessions, worktrees, memory/session, locks) is listed in `.builderforce/.gitignore`. BuilderForce keeps the managed block in that file up to date; any lines you add outside the block are kept.\n\n## Team directives\n\nWritten by you, not the scan, and shared with everyone who opens the repository:\n\n- `rules.md` — standing instructions the agent follows on every task here\n- `hooks.json` — actions at lifecycle points of every run (`stop`, `preTool`, `postTool`, `runEnd`), e.g. `{ \"hooks\": [{ \"on\": \"stop\", \"prompt\": \"Update README.md and DONE.md with the work completed.\" }] }`. Commands need a one-time approval on each machine. Run **BuilderForce: Edit Workspace Hooks** to start one.\n\n## Folders that contain several repositories\n\nWhen the open folder is a container of several repositories (not itself a repository), each repository's own `.builderforce/` is read as well (rules, hooks, architecture).\n",
  );

  // Retire the previous release's generated cache after the replacement outputs land.
  await fs.rm(path.join(bfDir, "scan.json"), { force: true }).catch((error: unknown) => {
    hostLog(`[codebase-scan] obsolete cache removal failed: ${String(error)}`);
  });
  return { grounding, manifests: data.manifests, overview, overviewStatus };
}
