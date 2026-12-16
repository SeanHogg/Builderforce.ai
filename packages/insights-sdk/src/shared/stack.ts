/**
 * Reading a JavaScript stack, ONCE. The error client needs every frame
 * (`parseStack`); the replay recorder needs the first frame and a fingerprint
 * (`firstFrame`, `errorFingerprint`). They used to carry separate parsers.
 */

import { fnv1a64 } from '@builderforce/interaction-contract';

export interface StackFrame {
  function?: string | null;
  file?: string | null;
  line?: number | null;
  column?: number | null;
}

/** Parse a V8/Firefox-style stack string into frames (best-effort). */
export function parseStack(stack: string | undefined): StackFrame[] | undefined {
  if (!stack) return undefined;
  const frames: StackFrame[] = [];
  for (const raw of stack.split('\n')) {
    const line = raw.trim();
    // "at fn (file:line:col)"  |  "at file:line:col"  |  "fn@file:line:col"
    const m =
      line.match(/^at\s+(.+?)\s+\((.+?):(\d+):(\d+)\)$/) ||
      line.match(/^at\s+(.+?):(\d+):(\d+)$/) ||
      line.match(/^(.+?)@(.+?):(\d+):(\d+)$/);
    if (!m) continue;
    if (m.length === 5) {
      frames.push({ function: m[1] || null, file: m[2] || null, line: Number(m[3]), column: Number(m[4]) });
    } else if (m.length === 4) {
      frames.push({ function: null, file: m[1] || null, line: Number(m[2]), column: Number(m[3]) });
    }
  }
  return frames.length ? frames : undefined;
}

/** The first frame of a V8 (`at …`) or Firefox/Safari (`fn@url:line:col`) stack, query strings removed. */
export function firstFrame(stack: string | undefined | null): string {
  if (!stack) return '';
  for (const line of stack.split('\n')) {
    const trimmed = line.trim();
    if (!/:\d+/.test(trimmed)) continue;
    if (!(trimmed.startsWith('at ') || trimmed.includes('@'))) continue;
    return trimmed.replace(/\?[^\s:)]*/g, '').slice(0, 300);
  }
  return '';
}

/** The first stack frame plus the message with digits removed, hashed: "row 17" and "row 18" are one issue. */
export function errorFingerprint(message: string, stack?: string | null): string {
  return fnv1a64(`${firstFrame(stack)}|${message.replace(/\d+/g, '')}`);
}
