import type { LocalFirstAttemptRecord } from "@seanhogg/builderforce-local-inference";

/**
 * The extension-host log line for a local-first attempt that did NOT serve. The run's
 * own trace records the same fallback as `llm.local_fallback` (brain-embedded); this
 * line also covers the scanner, which has no run trace. Every completion surface of the
 * routing seam (`modelRouting.ts`) passes it as its `onAttempt`.
 */
export function logLocalFirstAttempt(record: LocalFirstAttemptRecord): void {
  if (record.outcome === "served") return;
  const target = record.attempt.kind === "local" ? record.attempt.ref : "gateway";
  console.warn(`BuilderForce local-first: ${target} ${record.outcome}${record.detail ? ` (${record.detail})` : ""}`);
}
