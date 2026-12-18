/**
 * The knowledge file's worker (a `worker_threads` entry, bundled to `out/knowledgeVacuumWorker.js`, `esbuild.mjs`): ONE job per
 * worker, on this worker's own connection to a folder's `index.sqlite`, so the long synchronous statement never holds the extension
 * host's thread. The job says what it is (`job: "vacuum" | "checkpoint"`, {@link runKnowledgeFileJob}); a message without a known
 * kind fails with a reported error and never runs `VACUUM`. Never imports `vscode`.
 */

import { parentPort } from "node:worker_threads";
import { messageOf } from "../shared/messageOf";
import { runKnowledgeFileJob } from "./knowledgeFileJob";
import type { VacuumReply } from "./vacuumWorker";

const port = parentPort;
if (!port) throw new Error("knowledgeVacuumWorker must run in a worker thread");

const send = (reply: VacuumReply): void => port.postMessage(reply);

port.once("message", (job: unknown) => {
  try {
    runKnowledgeFileJob(job);
    send({ type: "done" });
  } catch (error) {
    send({ type: "error", error: messageOf(error) });
  }
});
