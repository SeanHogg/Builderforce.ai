/**
 * Repeat-suppressing log for the ACP runtime. An agent can emit the same stderr line on every model refresh, and a late
 * session update can arrive as a flood of chunks; one host-log line each costs extension-host time. This logs the FIRST
 * occurrence of a key, then only a "repeated N times" line at 10, 100, 1000, ... so nothing is silently lost.
 */

const MAX_LOGGED_CHARS = 400;
const KEY_CHARS = 120;
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;
const LEADING_TIMESTAMP = /^\s*\d{4}-\d\d-\d\dT[\d:.]+Z\s*/;

export interface RepeatLog {
  /** Log `message` the first time `key` is seen, then a count line at each power of ten. */
  note(key: string, message: string): void;
  /** Forget every key that starts with `prefix` (a new turn starts counting afresh). */
  reset(prefix: string): void;
}

export function createRepeatLog(log: (message: string) => void): RepeatLog {
  const counts = new Map<string, number>();
  return {
    note(key, message) {
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      if (n === 1) log(message);
      else if (n >= 10 && Number.isInteger(Math.log10(n))) log(`${message} (repeated ${n} times)`);
    },
    reset(prefix) {
      for (const key of counts.keys()) if (key.startsWith(prefix)) counts.delete(key);
    },
  };
}

/** A stderr line without colour codes or its timestamp, bounded: two lines that differ only by time share a key. */
export function stderrLineKey(line: string): string {
  return line.replace(ANSI, "").replace(LEADING_TIMESTAMP, "").slice(0, KEY_CHARS);
}

/** A bounded copy of a log line (agents echo whole response bodies on stderr). */
export function clipLogLine(line: string): string {
  return line.length > MAX_LOGGED_CHARS ? `${line.slice(0, MAX_LOGGED_CHARS)}... [${line.length - MAX_LOGGED_CHARS} more chars]` : line;
}
