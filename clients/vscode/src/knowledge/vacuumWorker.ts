/**
 * Runs `VACUUM` of a folder's knowledge file OFF the extension host's thread (AE-G077 Phase 2): ONE `worker_threads` worker per
 * job, started from the bundle entry beside `extension.js` (`out/knowledgeVacuumWorker.js`), built and spawned the way the L3 and
 * graph workers are (`l3Worker.ts`, `graphWorker.ts`: a `file` and a `spawn` seam). The worker opens its own connection to the file.
 *
 * Unlike those workers there is NO in-thread fallback: with no worker bundle the statement is not run at all ({@link VacuumOutcome}
 * `no-worker`), because a multi-GB `VACUUM` on the host's thread is the very stall this avoids. The disk is checked first
 * (`vacuumSpace`: about 2x the file free); a short disk skips the run with the figures, for the caller to log.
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
  return new Promise<VacuumOutcome>((resolve) => {
    let settled = false;
    let worker: VacuumWorkerHandle | undefined;
    const settle = (outcome: VacuumOutcome): void => {
      if (settled) return;
      settled = true;
      clearVacuumRunning(folderPath);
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
    worker.on("exit", (code: number) => settle({ ran: false, reason: "failed", error: `vacuum worker exited (${code})` }));
    worker.postMessage({ folderPath });
  });
}
