/**
 * User-visible dead-letter export and repair plan.
 *
 * Given dead-letter records, produce a JSON-serializable export and a plan
 * that says which entries can be requeued. Requeue is durable queues only,
 * and only when a payload is present. Best-effort entries, and any entry
 * with no payload, stay dead. The callable repair is
 * `exportAndRequeueDeadLetter` in `./deadLetterRepair.ts`.
 */

import { bodyOf, occurredAtOf, queueNameOf, reasonOf, retentionOf, type DeadLetterRecord } from "./deadLetterRecord.js";
import { classifyUserWorkQueue } from "./queueClass.js";
import type { OutboxRetention } from "./types.js";

export type { DeadLetterRecord } from "./deadLetterRecord.js";

export interface DeadLetterExportRow {
  id: string;
  queue: string;
  reason: string;
  occurredAt: string;
  payloadSummary: string;
}

export type StayDeadReason = "best-effort" | "missing-payload" | "unclassified";

export interface DeadLetterRepairDecision {
  id: string;
  queue: string;
  retention: OutboxRetention | "unclassified";
  action: "requeue" | "stay-dead";
  /** Present only when the entry must stay dead. */
  why?: StayDeadReason;
}

export interface DeadLetterRepairPlan {
  /** Durable entries that still have a payload. A later slice may requeue these ids. */
  requeue: DeadLetterRepairDecision[];
  /** Best-effort, missing payload, or a queue this classifier does not own. */
  stayDead: DeadLetterRepairDecision[];
}

export interface DeadLetterExportResult {
  entries: DeadLetterExportRow[];
  repair: DeadLetterRepairPlan;
}

const SUMMARY_LIMIT = 160;

function clip(value: string, limit: number): string {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit)}…`;
}

function summarizePayload(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return clip(value, SUMMARY_LIMIT);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value === "bigint") return String(value);
  try {
    const json = JSON.stringify(value);
    if (typeof json !== "string") return "";
    return clip(json, SUMMARY_LIMIT);
  } catch {
    return "[unserializable]";
  }
}

function decide(record: DeadLetterRecord): DeadLetterRepairDecision {
  const queue = queueNameOf(record);
  const retention = retentionOf(record, classifyUserWorkQueue(queue));
  const body = bodyOf(record);
  const id = typeof record.id === "string" ? record.id : "";
  if (!body.present) {
    return { id, queue, retention, action: "stay-dead", why: "missing-payload" };
  }
  if (retention === "best-effort") {
    return { id, queue, retention, action: "stay-dead", why: "best-effort" };
  }
  if (retention !== "durable" || id.trim() === "") {
    return { id, queue, retention, action: "stay-dead", why: "unclassified" };
  }
  return { id, queue, retention, action: "requeue" };
}

/**
 * Export dead letters and plan which ones a user may repair.
 * Does not mutate `records`, send anything, or delete a letter.
 */
export function exportDeadLetterAction(records: readonly DeadLetterRecord[]): DeadLetterExportResult {
  const entries: DeadLetterExportRow[] = [];
  const requeue: DeadLetterRepairDecision[] = [];
  const stayDead: DeadLetterRepairDecision[] = [];
  for (const record of records) {
    const body = bodyOf(record);
    entries.push({
      id: typeof record.id === "string" ? record.id : "",
      queue: queueNameOf(record),
      reason: reasonOf(record),
      occurredAt: occurredAtOf(record),
      payloadSummary: summarizePayload(body.present ? body.value : undefined),
    });
    const decision = decide(record);
    if (decision.action === "requeue") requeue.push(decision);
    else stayDead.push(decision);
  }
  return { entries, repair: { requeue, stayDead } };
}
