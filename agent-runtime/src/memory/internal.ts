import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { toPosixRel } from "@builderforce/agent-tools/node-path.js";
import { nodeWorkspaceFs } from "@builderforce/agent-tools/node-workspace";
import {
  isWorkspaceNotePath,
  WORKSPACE_NOTES_DIR,
  WORKSPACE_NOTES_FILES,
} from "@builderforce/agent-tools/watch-port";
import { walkWorkspace } from "@builderforce/agent-tools/workspace";
import { toPosixPath } from "@builderforce/code/walk";
import { resolveAgentRuntimeDir, resolveWorkspaceFilePath } from "../agents/workspace.js";
import { runTasksWithConcurrency } from "../utils/run-with-concurrency.js";

export type MemoryFileEntry = {
  path: string;
  absPath: string;
  mtimeMs: number;
  size: number;
  hash: string;
};

export { chunkMarkdown, remapChunkLines, type MemoryChunk } from "@builderforce/code/chunk";
export { parseSqliteMemoryEmbedding as parseEmbedding } from "@builderforce/agent-tools/node-code-index/sqlite-memory";

export function ensureDir(dir: string): string {
  try {
    fsSync.mkdirSync(dir, { recursive: true });
  } catch {
    // error-logging: directory creation is best-effort; a real failure surfaces on first use
  }
  return dir;
}

export function normalizeRelPath(value: string): string {
  return toPosixPath(value.trim())
    .replace(/^(?:\.\/)+/, "")
    .replace(/^\/+/, "");
}

export function normalizeExtraMemoryPaths(workspaceDir: string, extraPaths?: string[]): string[] {
  if (!extraPaths?.length) {
    return [];
  }
  const resolved = extraPaths
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) =>
      path.isAbsolute(value) ? path.resolve(value) : path.resolve(workspaceDir, value),
    );
  return Array.from(new Set(resolved));
}

// Helpers for working with the various built‑in memory locations. These
// functions centralize the canonical paths so that callers no longer duplicate
// the same literal strings across multiple modules.

/**
 * Legacy memory directory under the workspace root (`workspace/memory`).
 */
export function getLegacyMemoryDir(workspaceDir: string): string {
  return path.join(workspaceDir, WORKSPACE_NOTES_DIR);
}

/**
 * Canonical memory directory under `.builderforce` (`workspace/.builderforce/memory`).
 */
export function getCanonicalMemoryDir(workspaceDir: string): string {
  return path.join(resolveAgentRuntimeDir(workspaceDir), WORKSPACE_NOTES_DIR);
}

/**
 * Returns both the legacy and canonical memory directories (in that order).
 */
export function getDefaultMemoryDirs(workspaceDir: string): string[] {
  return [getLegacyMemoryDir(workspaceDir), getCanonicalMemoryDir(workspaceDir)];
}

/**
 * Returns the standard files that are treated as memory roots.
 */
export function getDefaultMemoryFilePaths(workspaceDir: string): string[] {
  return WORKSPACE_NOTES_FILES.map((file) => resolveWorkspaceFilePath(workspaceDir, file));
}

/** Literal inputs for the recursive watcher, including files that can be created later. */
export function getDefaultMemoryWatchPaths(workspaceDir: string): string[] {
  return [...getDefaultMemoryFilePaths(workspaceDir), ...getDefaultMemoryDirs(workspaceDir)];
}

export function isMemoryPath(relPath: string): boolean {
  return isWorkspaceNotePath(normalizeRelPath(relPath));
}

/** Read the same workspace-owned note text regardless of the selected builtin index. */
export async function readWorkspaceMemoryFile(
  workspaceDir: string,
  extraPaths: string[],
  params: { relPath: string; from?: number; lines?: number },
): Promise<{ text: string; path: string }> {
  const rawPath = params.relPath.trim();
  if (!rawPath) throw new Error("path required");
  const absPath = path.resolve(workspaceDir, rawPath);
  const relPath = toPosixRel(workspaceDir, absPath);
  const inWorkspace = relPath.length > 0 && !relPath.startsWith("..") && !path.isAbsolute(relPath);
  let allowedRoot = inWorkspace && isMemoryPath(relPath) ? workspaceDir : undefined;
  if (!allowedRoot) {
    for (const additionalPath of normalizeExtraMemoryPaths(workspaceDir, extraPaths)) {
      try {
        const stat = await fs.lstat(additionalPath);
        if (stat.isSymbolicLink()) continue;
        if (
          (stat.isDirectory() &&
            (absPath === additionalPath || absPath.startsWith(`${additionalPath}${path.sep}`))) ||
          (stat.isFile() && absPath === additionalPath)
        ) {
          allowedRoot = stat.isDirectory() ? additionalPath : path.dirname(additionalPath);
          break;
        }
      } catch {
        // error-logging: unreadable extra path is skipped; it simply grants no access
      }
    }
  }
  if (!allowedRoot || !absPath.endsWith(".md")) throw new Error("path required");
  const stat = await fs.lstat(absPath);
  if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("path required");
  const realPath = await fs.realpath(absPath);
  const expected = path.resolve(
    await fs.realpath(allowedRoot),
    path.relative(allowedRoot, absPath),
  );
  if (path.relative(expected, realPath) !== "") throw new Error("path required");
  const content = await fs.readFile(realPath, "utf-8");
  if (!params.from && !params.lines) return { text: content, path: relPath };
  const lines = content.split("\n");
  const start = Math.max(1, params.from ?? 1);
  const count = Math.max(1, params.lines ?? lines.length);
  return { text: lines.slice(start - 1, start - 1 + count).join("\n"), path: relPath };
}

async function walkMarkdownDirectory(dir: string, files: string[]) {
  const found = await walkWorkspace(nodeWorkspaceFs(dir), {
    start: "",
    unbounded: true,
    // Each configured memory directory is its own corpus, including its hidden folders.
    dirFilter: () => true,
    fileFilter: (rel) => rel.endsWith(".md"),
  });
  for (const rel of found.paths) files.push(path.join(dir, rel));
}

export async function listMemoryFiles(
  workspaceDir: string,
  extraPaths?: string[],
): Promise<string[]> {
  const result: string[] = [];
  const [memoryFile, altMemoryFile] = getDefaultMemoryFilePaths(workspaceDir);
  const [legacyDir, canonicalDir] = getDefaultMemoryDirs(workspaceDir);

  const addMarkdownFile = async (absPath: string) => {
    try {
      const stat = await fs.lstat(absPath);
      if (stat.isSymbolicLink() || !stat.isFile()) {
        return;
      }
      if (!absPath.endsWith(".md")) {
        return;
      }
      result.push(absPath);
    } catch {
      // error-logging: unreadable file is skipped from the markdown listing
    }
  };

  await addMarkdownFile(memoryFile);
  await addMarkdownFile(altMemoryFile);

  // Check both the legacy and canonical directories for markdown content.
  const dirsToScan = [legacyDir, canonicalDir];
  for (const dir of dirsToScan) {
    try {
      const dirStat = await fs.lstat(dir);
      if (!dirStat.isSymbolicLink() && dirStat.isDirectory()) {
        await walkMarkdownDirectory(dir, result);
      }
    } catch {
      // error-logging: missing or unreadable memory directory is skipped
    }
  }

  const normalizedExtraPaths = normalizeExtraMemoryPaths(workspaceDir, extraPaths);
  if (normalizedExtraPaths.length > 0) {
    for (const inputPath of normalizedExtraPaths) {
      try {
        const stat = await fs.lstat(inputPath);
        if (stat.isSymbolicLink()) {
          continue;
        }
        if (stat.isDirectory()) {
          await walkMarkdownDirectory(inputPath, result);
          continue;
        }
        if (stat.isFile() && inputPath.endsWith(".md")) {
          result.push(inputPath);
        }
      } catch {
        // error-logging: unreadable extra path is skipped from the listing
      }
    }
  }
  if (result.length <= 1) {
    return result;
  }
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const entry of result) {
    let key = entry;
    try {
      key = await fs.realpath(entry);
    } catch {
      // error-logging: realpath failure keeps the unresolved path as the dedupe key
    }
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(entry);
  }
  return deduped;
}

export function hashText(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export async function buildFileEntry(
  absPath: string,
  workspaceDir: string,
): Promise<MemoryFileEntry> {
  const stat = await fs.stat(absPath);
  const content = await fs.readFile(absPath, "utf-8");
  const hash = hashText(content);
  return {
    path: toPosixRel(workspaceDir, absPath),
    absPath,
    mtimeMs: stat.mtimeMs,
    size: stat.size,
    hash,
  };
}

export async function runWithConcurrency<T>(
  tasks: Array<() => Promise<T>>,
  limit: number,
): Promise<T[]> {
  const { results, firstError, hasError } = await runTasksWithConcurrency({
    tasks,
    limit,
    errorMode: "stop",
  });
  if (hasError) {
    throw firstError;
  }
  return results;
}
