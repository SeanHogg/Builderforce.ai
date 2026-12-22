/**
 * Wire capture and volatile-field masking: what a model request looked like, with everything that differs between two
 * runs of the same behaviour (ids, clocks, durations) masked. Moved here from the Brain's parity harness
 * (`brain-embedded/src/run/parity/recorder.ts` `copyWire`, `parity/normalise.ts` rules 1–5) because the bench needs it
 * outside tests: the cassette stores each request's masked hash to report request drift (spec §4 Modes). The parity
 * harness imports it from here; its own parity-only rules (wire defaults, uniform telemetry) stay with it.
 *
 *  1. Run ids. A UUID (and the `<epoch ms>-<base36>` fallback id) becomes `<id:N>` by order of first appearance, so a
 *     run that reuses one id where the other minted two is still seen.
 *  2. Wall-clock instants, by key: `ts`, `createdAt`, `startedAt`, `at`.
 *  3. Measured durations, by key: `durationMs`, `ttftMs`, `elapsedMs`. Kept as `<ms>` so presence is still compared.
 *  4. ISO-8601 instants inside text (a system prompt's clock line).
 *  5. Epoch-ms run clocks: `ide:<key>:<13 digits>` keeps the key and masks the clock as `<epoch>`.
 *
 * Nothing else is masked: not order, not counts, not wording. Pure: no I/O.
 */

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const FALLBACK_ID = /\b\d{13}-[a-z0-9]{6,}\b/g;
const ISO_INSTANT = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})/g;

const INSTANT_KEYS = new Set(["ts", "createdAt", "startedAt", "at"]);
const DURATION_KEYS = new Set(["durationMs", "ttftMs", "elapsedMs"]);

const EPOCH_RUN_CLOCK = /\b(ide:\d+:)\d{13}\b/g;

/** A deep copy of what the model was handed, without the live handles (`signal`, `transport`): the transcript arrays are mutated after the call returns. */
export function copyWire<T = Record<string, unknown>>(opts: Record<string, unknown>): T {
  const { signal: _signal, transport: _transport, ...rest } = opts;
  return JSON.parse(JSON.stringify(rest)) as T;
}

/** A masker with its own id numbering: one per record, so a record is numbered from 1. */
export function normaliser(): <T>(value: T) => T {
  const ids = new Map<string, number>();
  const idOf = (raw: string): string => {
    let n = ids.get(raw);
    if (n === undefined) { n = ids.size + 1; ids.set(raw, n); }
    return `<id:${n}>`;
  };
  // Every volatile token contains a hyphen or an ide: prefix. Preserve replacement order for ID numbering.
  const text = (s: string): string => s.includes("-") || s.includes("ide:")
    ? s.replace(UUID, idOf).replace(EPOCH_RUN_CLOCK, "$1<epoch>").replace(FALLBACK_ID, idOf).replace(ISO_INSTANT, "<iso>")
    : s;
  const walk = (v: unknown, key?: string): unknown => {
    if (typeof v === "string") return key && INSTANT_KEYS.has(key) ? "<iso>" : text(v);
    if (typeof v === "number") return key && DURATION_KEYS.has(key) ? "<ms>" : v;
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (x === undefined) continue;
        out[text(k)] = walk(x, k);
      }
      return out;
    }
    return v;
  };
  return (value) => walk(value) as typeof value;
}

/** Mask a whole record. */
export function normalise<T>(record: T): T {
  return normaliser()(record);
}
