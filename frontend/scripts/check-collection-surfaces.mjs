#!/usr/bin/env node
/**
 * Collection-surfaces ratchet — PRD 47 §7 (docs/specs/platform.md).
 *
 * ── THE RULE ─────────────────────────────────────────────────────────────────
 * Every surface that browses a collection of records renders through the ONE
 * shared `<Collection>` (components/collection/Collection.tsx), or its local
 * adapter `components/pm/LocalCollection.tsx`. Card | List, sort, paging, the
 * pinned header/footer, selection and the bulk bar are the Collection's job, so
 * a page that hand-rolls any of them is a second copy of it.
 *
 * Outside `components/collection/`, a `.tsx` under `src/` fails on:
 *   table              a `<table` element
 *   data-table-styles  an import/use of `dataTableStyles`
 *   data-table-class   `data-table` in a className
 *   view-toggle        `<ViewToggle` WITHOUT an `options=` prop (the card/table
 *                      flag pair is the Collection's; `options` mode-pickers are fine)
 *   pagination         `<Pagination` or an import of `components/Pagination`
 * Tests (`*.test.tsx` / `*.spec.tsx`) are ignored, as are comments.
 *
 * ── SHRINK-ONLY ALLOWLIST ────────────────────────────────────────────────────
 * The surfaces that predate the rule are listed per file, per rule, with a count,
 * in `collection-surfaces.allowlist.json`. Each migration wave removes rows; the
 * list must be EMPTY after W6 (PRD 47 §9 done-check 1). So:
 *   - a file/rule above its allowlisted count (absent = 0) fails, naming file:line;
 *   - a file/rule BELOW its allowlisted count also fails, telling the author to run
 *     `--update` — a slack entry is room for the next regression;
 *   - `--update` only removes or lowers entries. It refuses to add a file or raise a
 *     count (nothing is written, exit 1). The single exception is the first seed,
 *     when the allowlist file does not exist yet.
 *
 * The PERMANENT exclusions (PRD 47 §2 "Out of scope") are NOT in that file — they
 * are below, each with its reason, because they never shrink.
 *
 * ── USAGE ────────────────────────────────────────────────────────────────────
 *   node scripts/check-collection-surfaces.mjs            # the check (fast edit set)
 *   node scripts/check-collection-surfaces.mjs --update   # record a shrink (lower-only)
 *   --src <dir> / --allowlist <file>                      # point at a fixture tree
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectSourceFiles } from '../../scripts/lib/collectSourceFiles.mjs';
import { SKIP_DIRS } from '../../scripts/lib/skipDirs.mjs';
import { scanText, RULES, productionTsx, EXCLUSIONS, COLLECTION_HOME, RULE_HELP, excluded } from './lib/collectionRule.mjs';
export { scanText, RULES, PERMANENT_EXCLUSIONS } from './lib/collectionRule.mjs';

const here = resolve(fileURLToPath(new URL('.', import.meta.url)));

const argv = process.argv.slice(2);
const UPDATE = argv.includes('--update');
const flag = (name) => {
  const at = argv.indexOf(name);
  return at === -1 ? null : argv[at + 1] ?? null;
};
const srcDir = resolve(flag('--src') ?? resolve(here, '../src'));
const allowlistPath = resolve(flag('--allowlist') ?? resolve(here, 'collection-surfaces.allowlist.json'));
const UPDATE_HINT = 'node scripts/check-collection-surfaces.mjs --update';

export function measure(root) {
  const counts = new Map();
  const sites = new Map();
  const files = [];
  for (const file of collectSourceFiles(root, { match: productionTsx, skipDirs: SKIP_DIRS })) {
    const rel = relative(root, file).split('\\').join('/');
    files.push(rel);
    if (rel.startsWith(COLLECTION_HOME)) continue;
    for (const { rule, line } of scanText(readFileSync(file, 'utf8'))) {
      if (excluded(rel, rule)) continue;
      const entry = counts.get(rel) ?? {};
      entry[rule] = (entry[rule] ?? 0) + 1;
      counts.set(rel, entry);
      const k = `${rel}|${rule}`;
      sites.set(k, [...(sites.get(k) ?? []), line]);
    }
  }
  return { counts, sites, files };
}

// ── Allowlist ────────────────────────────────────────────────────────────────

function readAllowlist() {
  if (!existsSync(allowlistPath)) return null;
  const parsed = JSON.parse(readFileSync(allowlistPath, 'utf8'));
  return new Map(Object.entries(parsed.entries ?? {}));
}

function writeAllowlist(map) {
  const entries = Object.fromEntries(
    [...map.entries()]
      .filter(([, rules]) => Object.keys(rules).length > 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([file, rules]) => [file, Object.fromEntries(RULES.filter((r) => rules[r] > 0).map((r) => [r, rules[r]]))]),
  );
  const body = {
    $comment: [
      'PRD 47 §7 check:collection-surfaces — SHRINK-ONLY allowlist of pre-Collection surfaces.',
      'Each entry is a debt: migrate the surface onto <Collection> / LocalCollection, then run',
      `"${UPDATE_HINT}" to remove/lower it. --update never adds or raises an entry.`,
      'Permanent PRD 47 §2 exclusions live in scripts/check-collection-surfaces.mjs, not here.',
      'Must be empty after W6.',
    ],
    entries,
  };
  writeFileSync(allowlistPath, JSON.stringify(body, null, 2) + '\n', 'utf8');
}

/** `[{ file, rule, was, now }]` for every file/rule whose measured count differs from the allowlist. */
export function compare(allowlist, counts) {
  const out = [];
  const files = new Set([...allowlist.keys(), ...counts.keys()]);
  for (const file of files) {
    const allowed = allowlist.get(file) ?? {};
    const measured = counts.get(file) ?? {};
    for (const rule of RULES) {
      const was = allowed[rule] ?? 0;
      const now = measured[rule] ?? 0;
      if (was !== now) out.push({ file, rule, was, now });
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file) || RULES.indexOf(a.rule) - RULES.indexOf(b.rule));
}

const total = (map) => [...map.values()].reduce((sum, rules) => sum + Object.values(rules).reduce((s, n) => s + n, 0), 0);

// ── Main ─────────────────────────────────────────────────────────────────────

function main() {
  const { counts, sites, files } = measure(srcDir);

  // A permanent exclusion that matches nothing is a waiver for a surface that is gone.
  // A directory exclusion is checked on disk (it may hold no `.tsx` today, e.g. domains/canvas).
  const stale = EXCLUSIONS.filter((ex) =>
    ex.path.endsWith('/**') ? !existsSync(resolve(srcDir, ex.path.slice(0, -3))) : !files.includes(ex.path),
  );
  if (stale.length > 0) {
    console.error('❌  Permanent collection-surface exclusion(s) match no file — remove them from scripts/check-collection-surfaces.mjs:\n');
    for (const ex of stale) console.error(`  - ${ex.path}`);
    process.exit(1);
  }

  const allowlist = readAllowlist();

  if (allowlist === null) {
    if (!UPDATE) {
      console.error(`❌  No allowlist at ${relative(process.cwd(), allowlistPath)}. Seed it once with: ${UPDATE_HINT}`);
      process.exit(1);
    }
    writeAllowlist(counts);
    console.log(`✅  Collection-surfaces allowlist SEEDED: ${counts.size} file(s), ${total(counts)} offence(s).`);
    process.exit(0);
  }

  const diffs = compare(allowlist, counts);
  const raised = diffs.filter((d) => d.now > d.was);
  const lowered = diffs.filter((d) => d.now < d.was);

  if (raised.length > 0) {
    console.error(
      `❌  ${raised.length} collection surface(s) ${UPDATE ? 'are above the allowlist — not written; --update only shrinks it' : 'not on the allowlist or above their count'}:\n`,
    );
    for (const { file, rule, was, now } of raised) {
      const lines = sites.get(`${file}|${rule}`) ?? [];
      console.error(`  - ${file}  [${rule}] ${was} → ${now}: ${RULE_HELP[rule]}`);
      for (const line of lines) console.error(`      ${file}:${line}`);
    }
    console.error(
      '\n   A surface that browses a collection of records renders through the ONE <Collection>\n' +
        '   (components/collection/Collection.tsx) — or LocalCollection (components/pm/LocalCollection.tsx)\n' +
        '   for in-memory rows. It owns Card | List, sort, paging, selection and the bulk bar.\n' +
        '   A `<ViewToggle options={…}>` mode-picker is allowed. See PRD 47 §2/§7 in docs/specs/platform.md.\n',
    );
    process.exit(1);
  }

  if (UPDATE) {
    if (lowered.length === 0) {
      console.log('✅  Collection-surfaces allowlist already matches the tree — nothing to record.');
      process.exit(0);
    }
    writeAllowlist(counts);
    for (const { file, rule, was, now } of lowered) console.log(`📉  ${file} [${rule}]: ${was} → ${now}`);
    console.log(`📝  Allowlist written: ${counts.size} file(s), ${total(counts)} offence(s).`);
    process.exit(0);
  }

  if (lowered.length > 0) {
    console.error(`✅→❌  ${lowered.length} allowlist entr(ies) shrank — record the win so the list only ever shrinks:\n`);
    for (const { file, rule, was, now } of lowered) console.error(`  - ${file} [${rule}]: ${was} → ${now}`);
    console.error(`\n   Run: ${UPDATE_HINT}\n`);
    process.exit(1);
  }

  console.log(`✅  Collection surfaces OK — ${counts.size} allowlisted file(s), ${total(counts)} offence(s), none new.`);
}

// Run only when executed, so the pure scanner above can be imported on its own.
const invoked = process.argv[1] ? resolve(process.argv[1]).toLowerCase() : '';
if (invoked === fileURLToPath(import.meta.url).toLowerCase()) {
  if (UPDATE || flag('--src') || flag('--allowlist')) main();
  else (await import('./fileRules.mjs')).checkOne('check:collection-surfaces');
}
