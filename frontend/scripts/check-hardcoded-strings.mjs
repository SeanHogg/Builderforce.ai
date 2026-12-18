#!/usr/bin/env node
/**
 * Hard-coded user-facing strings in frontend UI source: the ONE implementation of the localization heuristic.
 *
 * The rule: if you touch a frontend page/component, you localize it in the same pass (next-intl, all five catalogs).
 * This script is the single guard behind both enforcement points, so they cannot disagree:
 *   - the PostToolUse hook `.claude/hooks/localize-guard.mjs` runs it on the ONE file just edited;
 *   - `frontend/scripts/checks.manifest.mjs` runs it over `frontend/src` in CI as a ratchet.
 *
 *   node scripts/check-hardcoded-strings.mjs <file...>   every finding in those files is a failure (exit 1), no baseline
 *   node scripts/check-hardcoded-strings.mjs             scan frontend/src; fail only on a finding NOT in the baseline
 *   node scripts/check-hardcoded-strings.mjs --update    rewrite the baseline from the current tree (writes the file; run once to seed)
 *
 * The heuristic is deliberately high-signal:
 *   - JSX text nodes with letters and NO braces (`>Save<`, `>New PRD<`); a translated node contains `{`.
 *   - Human-facing attribute literals (placeholder / aria-label / title / alt) given a double-quoted string, not `{expression}`.
 * Files under i18n/, tests and `*.d.ts` are skipped. The baseline (`.hardcoded-strings-baseline.txt`, beside this script) is
 * managed by `scripts/lib/ratchet.mjs`: one key per line (`<file relative to src>#<kind>:<text>`), shrink-only.
 */
import { readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectSourceFiles } from '../../scripts/lib/collectSourceFiles.mjs';
import { SKIP_DIRS } from '../../scripts/lib/skipDirs.mjs';

// A. Human-facing attribute literals with a double-quoted string value.
const ATTR_RE = /\b(placeholder|aria-label|title|alt)\s*=\s*"([^"{}]*[A-Za-z]{2,}[^"{}]*)"/;
// B. JSX text nodes: >text< with letters and no braces/tags inside.
// The `>` must not be the tail of an ARROW (`list.find((s) => s.kind === 'hero')?.cta && <button` reads as a text node otherwise).
const TEXT_RE = /(?<!=)>\s*([^<>{}]*[A-Za-z]{2,}[^<>{}]*?)\s*</;

const isNoise = (s) => {
  const t = s.trim();
  if (t.length < 2) return true;
  if (!/[A-Za-z]/.test(t)) return true;
  // single lowercase token with no space: likely code/enum/units (px, flex, id)
  if (!/\s/.test(t) && /^[a-z][a-z0-9_-]*$/.test(t)) return true;
  // looks like a CSS var / url / path / import
  if (/^(var\(|https?:|\/|\.\/|@)/.test(t)) return true;
  // Reads as CODE, not as a sentence; every one of these tokens is unambiguous.
  if (/(===|!==|=>|\?\.|&&|\|\||\)\s*[;,)]|\bconst\b|\breturn\b)/.test(t)) return true;
  return false;
};

// TYPE-LEVEL lines are not JSX: a generic argument (`Promise<void>`) looks like a JSX text node to the `>text<` heuristic.
const TYPE_DECL_RE = /^\s*(export\s+)?(declare\s+)?(interface|type)\s+[A-Za-z_$]/;
const GENERIC_RE = /[A-Za-z_$][A-Za-z0-9_$.]*\s*<[^<>]*>/;

/** Whether the heuristic applies to this path at all (UI source, not i18n catalogs, tests or declarations). */
export const isGuardedPath = (path) => {
  const p = path.replace(/\\/g, '/');
  return /\.(tsx|jsx)$/i.test(p) && !/\/i18n\/|\.(test|spec)\.|\.d\.ts$/i.test(p);
};

/**
 * Suspected hard-coded user-facing strings in one source text.
 * @param {string} src
 * @returns {{ ln: number, kind: string, text: string }[]}
 */
export function findHardcodedStrings(src) {
  const findings = [];
  const lines = src.split('\n');
  let typeBlockDepth = 0;
  let inTypeDecl = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue; // comment line

    // Track `interface X { ... }` / `type X = { ... }` bodies and skip them wholesale.
    if (!inTypeDecl && TYPE_DECL_RE.test(line)) {
      inTypeDecl = true;
      typeBlockDepth = 0;
    }
    if (inTypeDecl) {
      for (const ch of line) {
        if (ch === '{') typeBlockDepth++;
        else if (ch === '}') typeBlockDepth--;
      }
      // A declaration ends at its closing brace, or at the `;` of a brace-less one-liner (`type Id = string;`).
      if (typeBlockDepth <= 0 && (/[};]\s*$/.test(line) || !/[{]/.test(line))) inTypeDecl = false;
      continue;
    }

    // A standalone type annotation elsewhere: no JSX tag on the line, but a generic argument that mimics one.
    if (GENERIC_RE.test(line) && !/<\/|\/>/.test(line)) continue;
    const a = ATTR_RE.exec(line);
    if (a && !isNoise(a[2])) findings.push({ ln: i + 1, kind: a[1], text: a[2].trim() });
    const b = TEXT_RE.exec(line);
    if (b && !isNoise(b[1]) && !/\bt\(|\btc\(|\bt\.rich\(/.test(line)) findings.push({ ln: i + 1, kind: 'jsx-text', text: b[1].trim() });
  }
  return findings;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const here = dirname(fileURLToPath(import.meta.url));
  const srcDir = resolve(here, '..', 'src');
  const args = process.argv.slice(2);
  const update = args.includes('--update');
  const files = args.filter((a) => !a.startsWith('--'));

  if (files.length > 0) {
    // File mode (the edit hook): every finding in the named files fails; the baseline does not apply to a file being touched.
    let total = 0;
    for (const file of files) {
      if (!isGuardedPath(file)) continue;
      let src;
      try { src = readFileSync(file, 'utf8'); } catch (error) {
        console.error(`check-hardcoded-strings: cannot read ${file}: ${error.message}`);
        process.exit(2);
      }
      const findings = findHardcodedStrings(src);
      total += findings.length;
      for (const f of findings.slice(0, 8)) console.error(`  - ${file} line ${f.ln} (${f.kind}): "${f.text}"`);
      if (findings.length > 8) console.error(`  ...and ${findings.length - 8} more in ${file}`);
    }
    process.exit(total > 0 ? 1 : 0);
  }

  const { reportRatchet } = await import('../../scripts/lib/ratchet.mjs');
  const findings = [];
  for (const file of collectSourceFiles(srcDir, { match: /\.(tsx|jsx)$/, skipDirs: SKIP_DIRS })) {
    if (!isGuardedPath(file)) continue;
    const rel = relative(srcDir, file).split('\\').join('/');
    for (const f of findHardcodedStrings(readFileSync(file, 'utf8'))) {
      findings.push({ key: `${rel}#${f.kind}:${f.text}`, detail: `line ${f.ln}` });
    }
  }
  await reportRatchet({
    name: 'check-hardcoded-strings',
    baselinePath: resolve(here, '.hardcoded-strings-baseline.txt'),
    findings,
    unit: 'hard-coded user-facing strings',
    header: 'Hard-coded user-facing strings in frontend/src, carried as debt. Shrink-only.',
    fixHint: 'Route the string through next-intl (useTranslations/getTranslations, reuse common.*) and add it to all five catalogs src/i18n/messages/{en,zh,es,fr,de}.json.',
    update,
  });
}
