/**
 * The knowledge file's VACUUM worker (a `worker_threads` entry, bundled to `out/knowledgeVacuumWorker.js`, `esbuild.mjs`): ONE job
 * per worker — `VACUUM` of a folder's `index.sqlite` on this worker's own connection, so the long synchronous statement never
 * holds the extension host's thread. Never imports `vscode`.
 */

import { parentPort } from "node:worker_threads";
import { vacuumKnowledgeFile } from "@builderforce/agent-tools/node-knowledge-store";
import { messageOf } from "../shared/messageOf";
import type { VacuumReply } from "./vacuumWorker";

const port = parentPort;
if (!port) throw new Error("knowledgeVacuumWorker must run in a worker thread");

const send = (reply: VacuumReply): void => port.postMessage(reply);

port.once("message", (job: { folderPath: string }) => {
  try {
    vacuumKnowledgeFile(job.folderPath);
    send({ type: "done" });
  } catch (error) {
    send({ type: "error", error: messageOf(error) });
  }
});
