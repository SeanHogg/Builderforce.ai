/**
 * What `/launch` hands `createLocalLauncher({ onLog, onError })` (UX-04): the launcher's page logs and failures
 * written to the extension's ONE output channel ("BuilderForce", `logLine`), tagged `[launcher]` like the
 * other `[composer]` lines — no second channel. The runtime's callbacks carry a bare line (`onLog`) and an
 * unknown failure (`onError`); the service and phase, when a report names them, are inside that text.
 */
import { messageOf } from "../shared/messageOf";

/** One launcher log line, as the channel shows it. Blank lines are dropped (undefined). */
export function formatLauncherLog(line: string): string | undefined {
  const text = line.replace(/\s+$/, "");
  return text.trim() === "" ? undefined : `[launcher] ${text}`;
}

/** One launcher failure, as the channel shows it: the first line is the message, a stack (if any) follows indented. */
export function formatLauncherError(error: unknown): string {
  const head = `[launcher] error: ${messageOf(error).split("\n")[0]}`;
  const stack = error instanceof Error && error.stack ? error.stack.split("\n").slice(1, 4).map((row) => `  ${row.trim()}`) : [];
  return [head, ...stack].join("\n");
}

/** The `onLog` / `onError` pair for `createLocalLauncher`, writing through `write` (the output channel's `logLine`). */
export function launcherLogSinks(write: (line: string) => void): { onLog(line: string): void; onError(error: unknown): void } {
  return {
    onLog: (line) => {
      const formatted = formatLauncherLog(line);
      if (formatted !== undefined) write(formatted);
    },
    onError: (error) => write(formatLauncherError(error)),
  };
}
