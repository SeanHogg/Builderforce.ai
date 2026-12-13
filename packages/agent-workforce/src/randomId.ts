/** The ONE fresh id of this package: `<prefix>-<uuid>` (a time + random fallback where `crypto.randomUUID` is absent). Unique per call, not secret. */
export function randomId(prefix: string): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  return `${prefix}-${uuid ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
}
