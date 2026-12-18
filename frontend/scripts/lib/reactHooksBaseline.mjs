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

/**
 * The prune behind `--prune`: touches ONLY files already in the baseline, and only ever lowers them. An entry becomes
 * min(was, measured); one measured at zero (or whose file is gone — `measured` has no entry and `existing` says so) leaves
 * the list. A file above its baseline keeps its baseline (reported in `above`, never raised); a file NOT in the baseline is
 * never added, however many warnings it carries.
 *
 * @param {Map<string, number>} baseline
 * @param {Map<string, number>} measured counts for the baseline files that were linted (absent = 0)
 * @param {Set<string>} [unmeasured] baseline files whose lint result says nothing about their warnings (a fatal parse
 *   error, lint errors, or an ignored file): they read as zero, so they keep their entry untouched instead of being dropped
 * @returns {{ next: Map<string, number>, lowered: Array<{file: string, was: number, now: number}>, above: Array<{file: string, was: number, now: number}>, kept: string[] }}
 */
export function pruneBaseline(baseline, measured, unmeasured = new Set()) {
  const next = new Map();
  const lowered = [];
  const above = [];
  const kept = [];
  for (const [file, was] of baseline) {
    if (unmeasured.has(file)) {
      next.set(file, was);
      kept.push(file);
      continue;
    }
    const now = measured.get(file) ?? 0;
    if (now > was) above.push({ file, was, now });
    else if (now < was) lowered.push({ file, was, now });
    const remaining = Math.min(was, now > was ? was : now);
    if (remaining > 0) next.set(file, remaining);
  }
  return { next, lowered, above, kept };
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
