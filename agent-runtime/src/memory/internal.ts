import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { toPosixRel } from "@builderforce/agent-tools/node-path.js";
import { nodeWorkspaceFs } from "@builderforce/agent-tools/node-workspace";
import { walkWorkspace } from "@builderforce/agent-tools/workspace";
import { toPosixPath } from "@seanhogg/builderforce-code/walk";
import { resolveAgentRuntimeDir, resolveWorkspaceFilePath } from "../agents/workspace.js";
import { runTasksWithConcurrency } from "../utils/run-with-concurrency.js";

export type MemoryFileEntry = {
  path: string;
  absPath: string;
  mtimeMs: number;
  size: number;
  hash: string;
};

export type MemoryChunk = {
  startLine: number;
  endLine: number;
  text: string;
  hash: string;
};

export function ensureDir(dir: string): string {
  try {
    fsSync.mkdirSync(dir, { recursive: true });
  } catch {}
  return dir;
}

export function normalizeRelPath(value: string): string {
  return toPosixPath(value.trim()).replace(/^(?:\.\/)+/, "").replace(/^\/+/, "");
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
  return path.join(workspaceDir, "memory");
}

/**
 * Canonical memory directory under `.builderforce` (`workspace/.builderforce/memory`).
 */
export function getCanonicalMemoryDir(workspaceDir: string): string {
  return path.join(resolveAgentRuntimeDir(workspaceDir), "memory");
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
  return [
    resolveWorkspaceFilePath(workspaceDir, "MEMORY.md"),
    resolveWorkspaceFilePath(workspaceDir, "memory.md"),
  ];
}

/**
 * Patterns appropriate for passing to watchers; includes the markdown glob for
 * each default directory.
 */
export function getDefaultMemoryWatchPatterns(workspaceDir: string): string[] {
  const files = getDefaultMemoryFilePaths(workspaceDir);
  const dirs = getDefaultMemoryDirs(workspaceDir);
  const patterns: string[] = [];
  patterns.push(...files);
  for (const d of dirs) {
    patterns.push(path.join(d, "**", "*.md"));
  }
  return patterns;
}

export function isMemoryPath(relPath: string): boolean {
  const normalized = normalizeRelPath(relPath);
  if (!normalized) {
    return false;
  }
  if (normalized === "MEMORY.md" || normalized === "memory.md"
    || normalized === ".builderforce/MEMORY.md" || normalized === ".builderforce/memory.md") {
    return true;
  }
  // Daily logs are in .builderforce/memory/*.md
  return (
    normalized === "memory" ||
    normalized.startsWith("memory/") ||
    normalized.startsWith(".builderforce/memory/")
  );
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
  let allowed = inWorkspace && isMemoryPath(relPath);
  if (!allowed) {
    for (const additionalPath of normalizeExtraMemoryPaths(workspaceDir, extraPaths)) {
      try {
        const stat = await fs.lstat(additionalPath);
        if (stat.isSymbolicLink()) continue;
        if (stat.isDirectory() && (absPath === additionalPath || absPath.startsWith(`${additionalPath}${path.sep}`))
          || stat.isFile() && absPath === additionalPath) {
          allowed = true;
          break;
        }
      } catch {}
    }
  }
  if (!allowed || !absPath.endsWith(".md")) throw new Error("path required");
  const stat = await fs.lstat(absPath);
  if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("path required");
  const content = await fs.readFile(absPath, "utf-8");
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
    } catch {}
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
    } catch {}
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
      } catch {}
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
    } catch {}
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

export function chunkMarkdown(
  content: string,
  chunking: { tokens: number; overlap: number },
): MemoryChunk[] {
  const lines = content.split("\n");
  if (lines.length === 0) {
    return [];
  }
  const maxChars = Math.max(32, chunking.tokens * 4);
  const overlapChars = Math.max(0, chunking.overlap * 4);
  const chunks: MemoryChunk[] = [];

  let current: Array<{ line: string; lineNo: number }> = [];
  let currentChars = 0;

  const flush = () => {
    if (current.length === 0) {
      return;
    }
    const firstEntry = current[0];
    const lastEntry = current[current.length - 1];
    if (!firstEntry || !lastEntry) {
      return;
    }
    const text = current.map((entry) => entry.line).join("\n");
    const startLine = firstEntry.lineNo;
    const endLine = lastEntry.lineNo;
    chunks.push({
      startLine,
      endLine,
      text,
      hash: hashText(text),
    });
  };

  const carryOverlap = () => {
    if (overlapChars <= 0 || current.length === 0) {
      current = [];
      currentChars = 0;
      return;
    }
    let acc = 0;
    const kept: Array<{ line: string; lineNo: number }> = [];
    for (let i = current.length - 1; i >= 0; i -= 1) {
      const entry = current[i];
      if (!entry) {
        continue;
      }
      acc += entry.line.length + 1;
      kept.unshift(entry);
      if (acc >= overlapChars) {
        break;
      }
    }
    current = kept;
    currentChars = kept.reduce((sum, entry) => sum + entry.line.length + 1, 0);
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const lineNo = i + 1;
    const segments: string[] = [];
    if (line.length === 0) {
      segments.push("");
    } else {
      for (let start = 0; start < line.length; start += maxChars) {
        segments.push(line.slice(start, start + maxChars));
      }
    }
    for (const segment of segments) {
      const lineSize = segment.length + 1;
      if (currentChars + lineSize > maxChars && current.length > 0) {
        flush();
        carryOverlap();
      }
      current.push({ line: segment, lineNo });
      currentChars += lineSize;
    }
  }
  flush();
  return chunks;
}

/**
 * Remap chunk startLine/endLine from content-relative positions to original
 * source file positions using a lineMap.  Each entry in lineMap gives the
 * 1-indexed source line for the corresponding 0-indexed content line.
 *
 * This is used for session JSONL files where buildSessionEntry() flattens
 * messages into a plain-text string before chunking.  Without remapping the
 * stored line numbers would reference positions in the flattened text rather
 * than the original JSONL file.
 */
export function remapChunkLines(chunks: MemoryChunk[], lineMap: number[] | undefined): void {
  if (!lineMap || lineMap.length === 0) {
    return;
  }
  for (const chunk of chunks) {
    // startLine/endLine are 1-indexed; lineMap is 0-indexed by content line
    chunk.startLine = lineMap[chunk.startLine - 1] ?? chunk.startLine;
    chunk.endLine = lineMap[chunk.endLine - 1] ?? chunk.endLine;
  }
}

export function parseEmbedding(raw: string): number[] {
  try {
    const parsed = JSON.parse(raw) as number[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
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
