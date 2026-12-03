/**
 * The bridge's last-seen target and persisted rolling log, in ONE place (split out of `knowledgeBridge.ts`): where the graph
 * worker reads and writes the last full load (`knowledgeLastSeen.ts`), each outcome said in the BuilderForce output channel AND the rolling
 * log (`knowledgeRollingLog.ts`, under global storage, so a reload or a crash does not lose the lines that explain a first
 * load); the log's tail rides `loadTrace` into Copy diagnostics.
 */

import type { KnowledgeScopeRow } from "./knowledgeProtocol";
import { LAST_SEEN_MAX_BYTES, clearLastSeen, type LastSeenWriteReport } from "./knowledgeLastSeen";
import { forgetLastSeenInWorker } from "./graphWorker";
import { knowledgeLogFile, sharedRollingLog, type RollingLog } from "./knowledgeRollingLog";
import { log } from "./knowledgeService";
import { messageOf } from "../shared/messageOf";

/** Lines of the persisted rolling log a `loadTrace` answer carries. */
const LOG_TAIL_LINES = 80;

const mb = (n: number): string => `${(n / 1048576).toFixed(1)}MB`;

/** The log line of a last-seen write: written with size and time, or why it was not (over the cap, or the error). */
export function lastSeenWriteLine(rootId: string, r: LastSeenWriteReport): string {
  const notes = r.notes && r.notes.length > 0 ? `; ${r.notes.join("; ")}` : "";
  if (r.outcome === "written") return `written${r.mode ? ` (${r.mode})` : ""} root=${rootId} ${r.bytes}B (${mb(r.bytes)}) in ${r.ms}ms${notes}`;
  if (r.outcome === "oversize") {
    return `NOT written root=${rootId}: over the ${mb(LAST_SEEN_MAX_BYTES)} cap (at least ${r.bytes}B counted, ${r.ms}ms); the next open shows no last graph and reads the stored review${notes}`;
  }
  return `NOT written root=${rootId}: ${r.error ?? "write failed"} (${r.ms}ms)${notes}`;
}

/** Sign-out: forgets every remembered graph on disk AND in the graph worker's own copy of the last-seen states. */
export async function clearLastSeenEverywhere(storageDir: string): Promise<void> {
  forgetLastSeenInWorker(storageDir);
  await clearLastSeen(storageDir);
}

export class KnowledgeLastSeenHost {
  private readonly rolling: RollingLog;

  constructor(private readonly storageDir: string, private readonly keyOf: () => string) {
    this.rolling = sharedRollingLog(knowledgeLogFile(storageDir), { onError: (error) => log("log file", messageOf(error)) });
  }

  /** ONE line to the BuilderForce output channel AND the persisted rolling log. */
  note(tag: string, line: string): void {
    log(tag, line);
    this.rolling.append(`${tag}: ${line}`);
  }

  /** The newest lines of the rolling log, oldest first. */
  logTail(): Promise<string[]> {
    return this.rolling.tail(LOG_TAIL_LINES);
  }

  /** The last-seen write the graph WORKER made during a forwarded load: its outcome goes to the log like a host write's. */
  noteWorkerWrite(rootId: string, r: LastSeenWriteReport): void {
    this.note("lastSeen", lastSeenWriteLine(rootId, r));
  }

  /** The key, directory and scopes the worker writes the last-seen file under (`StoredGraphRequest.lastSeen`). */
  target(scopes: KnowledgeScopeRow[]): { storageDir: string; key: string; scopes: KnowledgeScopeRow[] } {
    return { storageDir: this.storageDir, key: this.keyOf(), scopes };
  }
}
