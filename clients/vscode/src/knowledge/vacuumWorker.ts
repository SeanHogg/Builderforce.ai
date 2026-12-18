/**
 * Runs `VACUUM` of a folder's knowledge file OFF the extension host's thread (AE-G077 Phase 2): ONE `worker_threads` worker per
 * job, started from the bundle entry beside `extension.js` (`out/knowledgeVacuumWorker.js`), built and spawned the way the L3 and
 * graph workers are (`l3Worker.ts`, `graphWorker.ts`: a `file` and a `spawn` seam). The worker opens its own connection to the file.
 *
 * Unlike those workers there is NO in-thread fallback: with no worker bundle the statement is not run at all ({@link VacuumOutcome}
 * `no-worker`), because a multi-GB `VACUUM` on the host's thread is the very stall this avoids. The disk is checked first
 * (`vacuumSpace`: about 2x the file free); a short disk skips the run with the figures, for the caller to log.
 *
 * The same worker bundle also runs the write-ahead log's PASSIVE checkpoint ({@link checkpointInWorker}), which the host's
 * connection never runs itself (agent-tools `walCheckpoint.ts`).
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { Worker } from "node:worker_threads";
import { vacuumSpace, type VacuumSpace } from "@builderforce/agent-tools/node-knowledge-store";
import { messageOf } from "../shared/messageOf";
import { clearVacuumRunning, markVacuumRunning } from "./vacuumRunning";

/** The bundle entry esbuild writes beside `out/extension.js`. */
export const VACUUM_WORKER_FILE = "knowledgeVacuumWorker.js";

export type VacuumReply = { type: "done" } | { type: "error"; error: string };

export type VacuumOutcome =
  | { ran: true }
  | { ran: false; reason: "low-disk"; space: VacuumSpace }
  | { ran: false; reason: "no-worker" }
  | { ran: false; reason: "failed"; error: string };

/** What the host uses of a `worker_threads` Worker (a test hands in its own). */
export interface VacuumWorkerHandle {
  postMessage(message: unknown): void;
  on(event: "message" | "error" | "exit", listener: (value: any) => void): unknown;
  terminate(): Promise<number> | void;
}

/** Seams, for tests. */
export interface VacuumWorkerSeams {
  /** The worker's script; `null` ⇒ none. Default: {@link VACUUM_WORKER_FILE} beside the bundle, when it exists. */
  file?: string | null;
  spawn?: (file: string) => VacuumWorkerHandle;
  /** Free-space check; default `vacuumSpace` over the volume. */
  space?: (folderPath: string) => VacuumSpace;
}

const workerFile = (): string | null => {
  const file = path.join(__dirname, VACUUM_WORKER_FILE);
  return fs.existsSync(file) ? file : null;
};

/** The worker's job (`vacuumWorkerEntry.ts`): `VACUUM`, or the WAL's PASSIVE checkpoint. Any other message fails, reported; it never runs VACUUM. */
export type KnowledgeFileJobKind = "vacuum" | "checkpoint";
export type KnowledgeFileJob = { folderPath: string; job: KnowledgeFileJobKind };

type JobOutcome = Exclude<VacuumOutcome, { reason: "low-disk" }>;

/** `VACUUM`s the folder's knowledge file in a worker; never rejects (the outcome says why it did not run). */
export async function vacuumInWorker(folderPath: string, seams: VacuumWorkerSeams = {}): Promise<VacuumOutcome> {
  let space: VacuumSpace;
  try {
    space = (seams.space ?? ((p) => vacuumSpace(p)))(folderPath);
  } catch (error) {
    return { ran: false, reason: "failed", error: messageOf(error) };
  }
  if (!space.ok) return { ran: false, reason: "low-disk", space };
  const file = seams.file === undefined ? workerFile() : seams.file;
  if (!file) return { ran: false, reason: "no-worker" };
  markVacuumRunning(folderPath);
  try {
    return await runInWorker(file, { folderPath, job: "vacuum" }, seams);
  } finally {
    clearVacuumRunning(folderPath);
  }
}

/**
 * The write-ahead log's PASSIVE checkpoint of the folder's file, in the same worker bundle on its own connection (agent-tools
 * `checkpointKnowledgeFile`): the host's connection never checkpoints inside a COMMIT. No disk check (a checkpoint needs no copy
 * of the file). With no bundle it answers `no-worker`; the store reports it and retries at the next threshold of growth. Never rejects.
 */
export async function checkpointInWorker(folderPath: string, seams: Omit<VacuumWorkerSeams, "space"> = {}): Promise<JobOutcome> {
  const file = seams.file === undefined ? workerFile() : seams.file;
  if (!file) return { ran: false, reason: "no-worker" };
  return runInWorker(file, { folderPath, job: "checkpoint" }, seams);
}

/** ONE worker per job: spawn, post the job, settle on its reply, an error or its exit, then terminate it. */
function runInWorker(file: string, job: KnowledgeFileJob, seams: Pick<VacuumWorkerSeams, "spawn">): Promise<JobOutcome> {
  return new Promise<JobOutcome>((resolve) => {
    let settled = false;
    let worker: VacuumWorkerHandle | undefined;
    const settle = (outcome: JobOutcome): void => {
      if (settled) return;
      settled = true;
      if (worker) void Promise.resolve(worker.terminate()).catch(() => undefined);
      resolve(outcome);
    };
    try {
      worker = (seams.spawn ?? ((f) => new Worker(f) as unknown as VacuumWorkerHandle))(file);
    } catch (error) {
      settle({ ran: false, reason: "failed", error: messageOf(error) });
      return;
    }
    worker.on("message", (reply: VacuumReply) => settle(reply.type === "done" ? { ran: true } : { ran: false, reason: "failed", error: reply.error }));
    worker.on("error", (error: unknown) => settle({ ran: false, reason: "failed", error: messageOf(error) }));
    worker.on("exit", (code: number) => settle({ ran: false, reason: "failed", error: `knowledge ${job.job} worker exited (${code})` }));
    worker.postMessage(job);
  });
}
