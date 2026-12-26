/** One dead letter as its export and its repair read it: which queue, why, when, and the body left to resend. */

import type { OutboxRetention } from "./types.js";

/** A dead letter, or the overlapping fields of an outbox entry. */
export interface DeadLetterRecord {
  id: string;
  /** Queue name. A string `key` is used when this is absent (lane name). */
  queue?: string;
  key?: unknown;
  item?: unknown;
  /** Explicit body. When the property is present, including null, it wins over `item`. */
  payload?: unknown;
  reason?: string;
  occurredAt?: string;
  retention?: OutboxRetention;
  deadLetter?: { reason?: string; at?: string };
}

export function queueNameOf(record: DeadLetterRecord): string {
  if (typeof record.queue === "string" && record.queue.trim() !== "") return record.queue.trim();
  if (typeof record.key === "string" && record.key.trim() !== "") return record.key.trim();
  return "";
}

export function reasonOf(record: DeadLetterRecord): string {
  const fromLetter = record.deadLetter?.reason;
  if (typeof fromLetter === "string" && fromLetter.trim() !== "") return fromLetter;
  if (typeof record.reason === "string") return record.reason;
  return "";
}

export function occurredAtOf(record: DeadLetterRecord): string {
  const fromLetter = record.deadLetter?.at;
  if (typeof fromLetter === "string" && fromLetter.trim() !== "") return fromLetter;
  if (typeof record.occurredAt === "string") return record.occurredAt;
  return "";
}

/**
 * The body a repair may resend. An explicit `payload` property, even null,
 * wins over `item` so a stripped body cannot be repaired from a stale item.
 */
export function bodyOf(record: DeadLetterRecord): { present: boolean; value: unknown } {
  if ("payload" in record) {
    const value = record.payload;
    return { present: value !== undefined && value !== null, value };
  }
  if ("item" in record && record.item !== undefined && record.item !== null) {
    return { present: true, value: record.item };
  }
  return { present: false, value: undefined };
}

/**
 * A known queue name wins over the retention stamp, so diagnostics telemetry built
 * as durable is not repaired as user work. An unknown queue may still use its stamp;
 * otherwise it stays unclassified. The caller brings the classifier it is specified by.
 */
export function retentionOf(
  record: DeadLetterRecord,
  classified: { retention: OutboxRetention } | null | undefined,
): OutboxRetention | "unclassified" {
  if (classified) return classified.retention;
  if (record.retention === "durable" || record.retention === "best-effort") return record.retention;
  return "unclassified";
}
