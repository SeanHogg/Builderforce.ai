/**
 * The lower-only merge behind `--update`.
 *
 * @param {Map<string, number>} baseline current entries (absent = 0)
 * @param {Map<string, number>} measured measured counts for files in scope (absent = 0)
 * @param {Iterable<string>} scope the files that were measured
 * @param {boolean} allowRaise write measured counts that exceed the baseline
 * @returns {{ next: Map<string, number>, lowered: Array<{file: string, was: number, now: number}>, raised: Array<{file: string, was: number, now: number}> }}
 */
export function mergeBaseline(baseline, measured, scope, allowRaise) {
  const next = new Map(baseline);
  const lowered = [];
  const raised = [];
  for (const file of new Set(scope)) {
    const was = baseline.get(file) ?? 0;
    const now = measured.get(file) ?? 0;
    if (now > was) raised.push({ file, was, now });
    else if (now < was) lowered.push({ file, was, now });
    const kept = now > was && !allowRaise ? was : now;
    if (kept > 0) next.set(file, kept);
    else next.delete(file);
  }
  return { next, lowered, raised };
}

/** @param {Map<string, number>} entries */
export function serializeBaseline(entries) {
  const header =
    '# React-hooks warnings per file, for the rules eslint.config.js turns off.\n' +
    '# This list may only SHRINK — see scripts/check-react-hooks-ratchet.mjs.\n' +
    '# Lower it with: node scripts/check-react-hooks-ratchet.mjs --update [--file <path> | --changed]\n' +
    '# (lower-only; a raise needs --allow-raise "<reason>").\n';
  const body = [...entries.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([file, n]) => `${file} ${n}`);
  return header + body.join('\n') + (body.length ? '\n' : '');
}
