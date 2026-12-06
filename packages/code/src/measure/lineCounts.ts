/**
 * lineCounts.ts — THE two line counts every host agrees on: physical lines (what an editor shows) and code lines
 * (non-blank lines that survive comment masking). Pure and runtime-neutral.
 */

import { codeLanguageOf, maskSource } from '../parse/index.js';

/** Lines in a text: 0 when empty, a trailing LF does not open a new line. */
export function physicalLineCount(text: string): number {
  if (text.length === 0) return 0;
  let n = 1;
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) n++;
  return text.endsWith('\n') ? n - 1 : n;
}

/** Non-blank lines of `text` once its comments are blanked (strings stay: a `//` inside a string is code). */
export function codeLineCount(text: string, path: string): number {
  const masked = maskSource(text, codeLanguageOf(path)).code;
  let n = 0;
  for (const line of masked.split('\n')) if (line.trim() !== '') n++;
  return n;
}
