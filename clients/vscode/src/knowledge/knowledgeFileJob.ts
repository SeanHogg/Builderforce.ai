/**
 * What the knowledge file's worker (`vacuumWorkerEntry.ts`) does with the one message it gets: `job: "vacuum"` runs `VACUUM`,
 * `job: "checkpoint"` the write-ahead log's PASSIVE checkpoint, both on the worker's own connection (agent-tools). Anything else
 * (no kind, an unknown kind, no folder) THROWS, so the worker replies with an error: an unrecognized message never runs `VACUUM`.
 * Never imports `vscode`.
 */

import { checkpointKnowledgeFile, vacuumKnowledgeFile } from "@builderforce/agent-tools/node-knowledge-store";

/** The work of one message; the files' functions are seams for tests. */
export function runKnowledgeFileJob(
  message: unknown,
  run: { vacuum: (folderPath: string) => void; checkpoint: (folderPath: string) => void } = { vacuum: vacuumKnowledgeFile, checkpoint: checkpointKnowledgeFile },
): void {
  const { folderPath, job } = (message ?? {}) as { folderPath?: unknown; job?: unknown };
  if (typeof folderPath !== "string" || folderPath.length === 0) throw new Error("knowledge file job without a folder path");
  if (job === "vacuum") return run.vacuum(folderPath);
  if (job === "checkpoint") return run.checkpoint(folderPath);
  throw new Error(`unknown knowledge file job: ${JSON.stringify(job)}`);
}
