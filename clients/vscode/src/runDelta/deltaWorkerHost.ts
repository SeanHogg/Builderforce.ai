/**
 * Runs the engine OFF the extension host's thread (PRD 41 §C14 budget): one `worker_threads` worker per delta, started from
 * the bundle entry beside `extension.js` (`out/runDeltaWorker.js`, built like the extraction pool's worker), terminated when
 * the caller's signal aborts — so the delta's budget truly preempts a slow rule.
 *
 * No worker file (the test harness, a dev run before the bundle exists): the same `computePrepared` runs in this thread.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { Worker } from "node:worker_threads";
import type { RunDelta } from "@builderforce/agent-tools/run-delta";
import { assembleBounded, PartsReceiver } from "../workers/boundedTransfer";
import { RUN_DELTA_ARRAYS, SCAN_ARRAYS, type DeltaWorkerReply, type ScanReport } from "./deltaWorkerProtocol";
import { scanPrepared, type PreparedScan } from "@builderforce/agent-tools/prefetch";
import { computePrepared, type PreparedDelta } from "./preparedPorts";

/** The bundle entry esbuild writes beside `out/extension.js`. */
export const DELTA_WORKER_FILE = "runDeltaWorker.js";

const workerFile = (): string | undefined => {
  const file = path.join(__dirname, DELTA_WORKER_FILE);
  return fs.existsSync(file) ? file : undefined;
};

/** The delta of `prepared`, in a worker when the bundle has one. Rejects on `signal` (and the worker is terminated). */
export function computeInWorker(prepared: PreparedDelta, signal?: AbortSignal): Promise<RunDelta> {
  const file = workerFile();
  if (!file) return computePrepared(prepared);
  return runPrepared(file, prepared, signal, (reply, parts) => {
    if (reply.type === "ok") return assembleBounded(reply.delta, parts, RUN_DELTA_ARRAYS);
    throw new Error("run_delta_worker_reply:" + reply.type);
  });
}

export const scanInWorker: typeof scanPrepared = (prepared, signal) => {
  const file = workerFile();
  if (!file) return scanPrepared(prepared, signal);
  return runPrepared<ScanReport>(file, prepared, signal, (reply, parts) => {
    if (reply.type === "scan") return assembleBounded(reply.report, parts, SCAN_ARRAYS);
    throw new Error("scan_worker_reply:" + reply.type);
  });
};

function runPrepared<T>(file: string, prepared: PreparedDelta | PreparedScan, signal: AbortSignal | undefined,
  receive: (reply: DeltaWorkerReply, parts: PartsReceiver) => T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("run_delta_aborted"));
    const worker = new Worker(file);
    let finished = false;
    const onAbort = (): void => { done(); reject(new Error("run_delta_aborted")); };
    const done = (): void => {
      finished = true;
      signal?.removeEventListener("abort", onAbort);
      void worker.terminate();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    // A scan and a delta both send bounded parts before their final result.
    const parts = new PartsReceiver();
    const onMessage = (reply: DeltaWorkerReply): void => {
      if (finished || parts.accept(reply)) return;
      worker.off("message", onMessage);
      done();
      try {
        if (reply.type === "error") throw Object.assign(new Error(reply.error), reply.code ? { code: reply.code } : {});
        resolve(receive(reply, parts));
      } catch (error) { reject(error); } finally { parts.clear(); }
    };
    worker.on("message", onMessage);
    worker.once("error", (error) => { if (!finished) { done(); reject(error); } });
    worker.once("exit", (code) => {
      signal?.removeEventListener("abort", onAbort);
      if (!finished) reject(new Error(`run_delta_worker_exit:${code}`));
    });
    try { worker.postMessage(prepared); } catch (error) { done(); reject(error); }
  });
}
