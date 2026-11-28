/** Opaque, host-issued run identity. Reuse it across steps, model usage, outcomes and deltas. */
export type RunRef = string;

/** A chat may run in multiple processes. Allocate an execution id independent of the chat id and clock. */
export function newBrainRunRef(): RunRef {
  const suffix = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `ide:${suffix}`;
}
