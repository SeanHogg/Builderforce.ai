/**
 * The VS Code host's {@link CodeSizePort}: `git ls-files` and `git rev-parse` through agent-tools' ONE git runner, files
 * read from disk. The same `measureCodeSize` core the `measure_code_size` tool runs, over this machine instead of a
 * tool call's shell — used by `/loc` and the run-start baseline (`codeSizeAtRun.ts`).
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { runGit } from "@builderforce/agent-tools/node-git-history";
import { HARD_MEASURE_MAX_FILES, measureCodeSize, type CodeSizePort } from "@builderforce/agent-tools";
import { spawnBlobReader } from "./gitBlobReader";

const LIST_TIMEOUT_MS = 60_000;
const LIST_MAX_BUFFER = 64 * 1024 * 1024;

export function nodeCodeSizePort(root: string, signal?: AbortSignal): CodeSizePort {
  return {
    listTracked: async (scope) => {
      const listed = await runGit(root, ["ls-files", "-z", "--", scope], { timeoutMs: LIST_TIMEOUT_MS, maxBuffer: LIST_MAX_BUFFER });
      return listed.stdout === undefined ? null : listed.stdout.split("\0");
    },
    read: (file) => fs.readFile(path.join(root, file), "utf8"),
    head: async () => (await runGit(root, ["rev-parse", "HEAD"], { timeoutMs: LIST_TIMEOUT_MS })).stdout?.trim() || null,
    ...(signal ? { signal } : {}),
  };
}

/**
 * The committed tree at HEAD (not the working tree): `git ls-tree` for the listing and ONE `git cat-file --batch` for the
 * bytes, so a run's own edits can never leak into its "before" measurement. Closed when the measurement ends.
 */
export async function measureHeadCodeSize(
  root: string,
  report: (error: unknown) => void,
  signal?: AbortSignal,
): Promise<Awaited<ReturnType<typeof measureCodeSize>>> {
  const head = (await runGit(root, ["rev-parse", "HEAD"], { timeoutMs: LIST_TIMEOUT_MS })).stdout?.trim();
  if (!head) return { error: "no commit to measure" };
  const reader = spawnBlobReader(root, head, report);
  try {
    return await measureCodeSize({
      listTracked: async (scope) => {
        const listed = await runGit(root, ["ls-tree", "-r", "-z", "--full-name", "--name-only", head, "--", scope], { timeoutMs: LIST_TIMEOUT_MS, maxBuffer: LIST_MAX_BUFFER });
        return listed.stdout === undefined ? null : listed.stdout.split("\0");
      },
      read: reader.read,
      head: async () => head,
      ...(signal ? { signal } : {}),
    }, { maxFiles: HARD_MEASURE_MAX_FILES });
  } finally {
    reader.close();
  }
}
