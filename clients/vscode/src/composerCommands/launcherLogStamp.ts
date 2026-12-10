/**
 * Puts the launcher runtime's output on the wire form the Environments panel reads (`LauncherEnvironmentLogLine`).
 *
 * The runtime's lines carry an optional `at`. A line without one is dated here, ONCE: the window the runtime returns
 * is a sliding tail, so each frame repeats the lines of the one before. The overlap is found by POSITION (the longest
 * run the previous window ends with and this one starts with), so a line keeps the instant it was first seen across
 * frames — and the panel, which finds the same overlap, never re-emits it. No vscode import.
 */
import type { EnvironmentLogLine } from "@seanhogg/builderforce-webcontainers/launcher/server";
import type { LauncherEnvironmentLogLine } from "../panels/bridgeProtocol";

const wire = (line: EnvironmentLogLine, at: number): LauncherEnvironmentLogLine => ({
  serviceId: line.serviceId,
  text: line.text,
  at,
  ...(line.source === "runtime" ? { source: "runtime" as const } : {}),
});

const sameLine = (previous: LauncherEnvironmentLogLine, line: EnvironmentLogLine): boolean =>
  previous.serviceId === line.serviceId
  && previous.text === line.text
  && (previous.source === "runtime") === (line.source === "runtime")
  && (line.at === undefined || previous.at === line.at);

/** How many of `previous`'s last lines `lines` starts with (the longest such run). */
function overlapOf(previous: readonly LauncherEnvironmentLogLine[], lines: readonly EnvironmentLogLine[]): number {
  for (let k = Math.min(previous.length, lines.length); k > 0; k--) {
    let same = true;
    for (let i = 0; i < k && same; i++) same = sameLine(previous[previous.length - k + i]!, lines[i]!);
    if (same) return k;
  }
  return 0;
}

/**
 * `lines` as wire lines. A dated line keeps its `at`; an undated one keeps the instant it had in `previous` when it
 * is part of the overlap, else gets `now` (never earlier than the line before it).
 */
export function stampLogLines(
  previous: readonly LauncherEnvironmentLogLine[],
  lines: readonly EnvironmentLogLine[],
  now: number,
): LauncherEnvironmentLogLine[] {
  const kept = overlapOf(previous, lines);
  const out: LauncherEnvironmentLogLine[] = [];
  let last = kept > 0 ? previous[previous.length - kept]!.at : 0;
  lines.forEach((line, index) => {
    const at = line.at ?? (index < kept ? previous[previous.length - kept + index]!.at : Math.max(now, last));
    last = Math.max(last, at);
    out.push(wire(line, at));
  });
  return out;
}
