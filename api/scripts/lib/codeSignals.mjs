/**
 * The counting behind `check-code-signals.mjs` (zero-cost-platform spec §0.3, §0.5): each signal in
 * `scripts/code-signals.json` is a regex with fixed `include` / `exclude` globs; this counts its matches over a set of
 * files and turns counts into ratchet findings. Pure but for `readSignals`.
 *
 *   { id, title, pattern, flags?, include, exclude?, baseline, target, phase, manual?, countFiles?, note? }
 *
 * `manual` signals have no regex: they are listed and never counted. `countFiles` counts the FILES that match once
 * instead of every match (D6). Tests are never counted. Globs are the `/walk` matcher's (`globMatcher`, compiled once).
 *
 * The ratchet keys are `<id>#<n>` for n = 1..count: the baseline holds `<id>#1..<id>#baseline`, so a count above its
 * baseline is exactly the keys past it, and `reportRatchet` needs no second mechanism.
 */
import { readFileSync } from 'node:fs';
import { globMatcher } from '../../../packages/code/src/walk/glob.ts';

/** A test path by the rule every signal shares (`__tests__/` dirs count; configs do not). Not `moduleImports.isTestFile`. */
export const isSignalTestPath = (path) => /(^|\/)__tests__\//.test(path) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(path);

/** Parse a signals file; a malformed one throws, because a guard that cannot read its table must not pass. */
export function readSignals(path) {
  const parsed = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(parsed.signals)) throw new Error(`${path}: expected { "signals": [...] }`);
  const seen = new Set();
  for (const s of parsed.signals) {
    if (typeof s.id !== 'string' || seen.has(s.id)) throw new Error(`${path}: signal id missing or duplicated: ${s.id}`);
    seen.add(s.id);
    for (const field of ['baseline', 'target']) {
      if (!Number.isInteger(s[field]) || s[field] < 0) throw new Error(`${path}: ${s.id}.${field} must be a non-negative integer`);
    }
    if (s.manual) continue;
    if (typeof s.pattern !== 'string' || !Array.isArray(s.include) || s.include.length === 0) {
      throw new Error(`${path}: ${s.id} needs a pattern and include globs (or manual: true)`);
    }
  }
  return parsed.signals;
}

/** Each counted signal with its regex and matchers compiled once. Manual signals are not in the result. */
export function compileSignals(signals) {
  return signals.filter((s) => !s.manual).map((signal) => ({
    signal,
    regex: new RegExp(signal.pattern, `${(signal.flags ?? '').replace(/g/g, '')}g`),
    include: signal.include.map(globMatcher),
    exclude: (signal.exclude ?? []).map(globMatcher),
  }));
}

/** Does this signal count this path (never a test)? */
const applies = (c, path) => !isSignalTestPath(path) && c.include.some((m) => m(path)) && !c.exclude.some((m) => m(path));

/** Every path at least one compiled signal counts: what the guard has to read. */
export const candidatePaths = (compiled, paths) => paths.filter((p) => compiled.some((c) => applies(c, p)));

/** Count one file's text into `counts` (id → number) for every signal that applies to its path. */
export function countFile(compiled, path, text, counts) {
  for (const c of compiled) {
    if (!applies(c, path)) continue;
    let n = 0;
    for (const _ of text.matchAll(c.regex)) {
      n += 1;
      if (c.signal.countFiles) break;
    }
    if (n > 0) counts.set(c.signal.id, (counts.get(c.signal.id) ?? 0) + n);
  }
}

/** id → count over `files` (`{ path, text }`), every counted signal present (0 when nothing matched). */
export function countSignals(compiled, files) {
  const counts = new Map(compiled.map((c) => [c.signal.id, 0]));
  for (const { path, text } of files) countFile(compiled, path, text, counts);
  return counts;
}

const keyOf = (id, n) => `${id}#${n}`;

/** The baseline as `reportRatchet` reads it: `<id>#1..<id>#baseline` for every counted signal, one key per line. */
export function baselineText(signals) {
  const keys = signals.filter((s) => !s.manual).flatMap((s) => Array.from({ length: s.baseline }, (_, i) => keyOf(s.id, i + 1)));
  return `${keys.join('\n')}\n`;
}

/**
 * `scripts/code-signals.json` as text (pure): the document's other keys as they are, then one signal per line, so a
 * baseline change is a one-line diff and the hand-kept layout survives `--update`.
 */
export function signalsFileText(document, signals) {
  const { signals: _ignored, ...rest } = document;
  const value = (v) => (Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(', ')}]` : JSON.stringify(v));
  const row = (s) => `{ ${Object.entries(s).map(([k, v]) => `${JSON.stringify(k)}: ${value(v)}`).join(', ')} }`;
  const head = Object.entries(rest).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`);
  const rows = signals.map((s) => `    ${row(s)}`);
  return ['{', ...head, '  "signals": [', rows.join(',\n'), '  ]', '}', ''].join('\n');
}

/** The findings for `reportRatchet`: `<id>#1..<id>#count`; the first key past a baseline names `id now/baseline (target)`. */
export function signalFindings(signals, counts) {
  return signals.filter((s) => !s.manual).flatMap((s) => {
    const now = counts.get(s.id) ?? 0;
    return Array.from({ length: now }, (_, i) => ({
      key: keyOf(s.id, i + 1),
      detail: i + 1 === s.baseline + 1
        ? `${s.id} ${now}/${s.baseline} (target ${s.target}): ${s.title}${s.note ? ` [${s.note}]` : ''}`
        : i + 1 > s.baseline ? '...' : '',
    }));
  });
}

/**
 * The next signals file for `--update`: every baseline that fell is lowered to the count; one that rose keeps its stored
 * baseline and is reported in `refused`. With `rebaseline` (the one-time seeding, `--rebaseline`) each baseline becomes
 * exactly the measured count, up or down.
 */
export function lowerBaselines(signals, counts, { rebaseline = false } = {}) {
  const refused = [];
  const next = signals.map((s) => {
    if (s.manual) return s;
    const now = counts.get(s.id) ?? 0;
    if (rebaseline) return { ...s, baseline: now };
    if (now > s.baseline) {
      refused.push({ id: s.id, baseline: s.baseline, now });
      return s;
    }
    return { ...s, baseline: now };
  });
  return { signals: next, refused };
}
