#!/usr/bin/env node
/**
 * Hard-coded user-facing strings in frontend UI source. The heuristic is the ONE shared implementation in
 * `packages/agent-tools/src/run-delta/rules/support/uiLiterals.mjs`; this script is its frontend guard.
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
// The detection itself is shared with the run delta's `hardcoded-ui-string` rule: one implementation, two consumers.
import { findHardcodedStrings, isGuardedPath } from '../../packages/agent-tools/src/run-delta/rules/support/uiLiterals.mjs';

export { findHardcodedStrings, isGuardedPath };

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
