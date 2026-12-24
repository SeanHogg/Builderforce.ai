#!/usr/bin/env node
/**
 * check-roadmap-entries — the roadmap is data, so it is checked like data.
 *
 * ── WHY ──────────────────────────────────────────────────────────────────────────
 * A roadmap that names an entry nobody can find, or depends on one that does not exist,
 * is fiction with a table of contents. ROADMAP.md and the ten program files in
 * docs/roadmap/ are held to one contract:
 *
 *   • every ```yaml roadmap block has a unique id whose prefix is its program's;
 *   • priority and status come from a closed set;
 *   • every dependency names an entry that exists, and dependencies do not loop;
 *   • `blocked` names a blocker and nothing else does ("no blocker named means not blocked");
 *   • the execution order in ROADMAP.md cites only real entry ids, ranked 1..N without a gap;
 *   • every top-level gap-register line carries a `PROGRAM-Gnnn` id with a known prefix;
 *   • the headline acceptance sentence in ROADMAP.md and README.md (percent, done of total,
 *     and the open split into in progress / blocked / planned) matches the parsed entries;
 *   • every entry's status matches docs/roadmap/STATUS-LEDGER.json, so a status change, an
 *     added entry or a removed entry is a visible, reviewed diff. After an intended change run
 *     `node scripts/check-roadmap-entries.mjs --write-ledger` to rewrite the ledger.
 *
 * The block is flat YAML (scalars and string lists), parsed here without a dependency.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { roadmapGaps } from './lib/roadmapGaps.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const roadmapDir = path.join(repoRoot, 'docs', 'roadmap');
const LEDGER_FILE = 'STATUS-LEDGER.json';
const LEDGER_PATH = path.join(roadmapDir, LEDGER_FILE);
const WRITE_LEDGER_FLAG = '--write-ledger';
const WRITE_LEDGER_COMMAND = `node scripts/check-roadmap-entries.mjs ${WRITE_LEDGER_FLAG}`;

/** Entry-id prefix → the `program:` slug every entry with that prefix carries. */
const PROGRAMS = {
  WC: 'webcontainers',
  AE: 'autonomous-execution',
  AVR: 'agent-virtualization',
  SEC: 'security-shield',
  REL: 'reliability-release',
  HOST: 'application-hosting',
  AI: 'local-ai-runtime',
  MEM: 'evermind-knowledge',
  UX: 'execution-experience',
  COM: 'commercialization',
};
const AUDIT_GAP_PREFIXES = ['UP', 'MCP', 'CIX', 'INF', 'OWN', 'CHAT', 'SHELL', 'AUTH', 'SECP', 'DEP'];
const GAP_PREFIXES = [...Object.keys(PROGRAMS), 'MAINT', 'DEFER', ...AUDIT_GAP_PREFIXES];
const PRIORITIES = new Set(['P0', 'P1', 'P2']);
const STATUSES = new Set(['planned', 'in-progress', 'blocked', 'done']);

const problems = [];
const fail = (where, message) => problems.push(`${where}: ${message}`);

/** Lines of `text` outside fenced code blocks, as [lineNumber, line]. */
function* unfenced(text) {
  let fenced = false;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*```/.test(lines[i])) {
      fenced = !fenced;
      continue;
    }
    if (!fenced) yield [i + 1, lines[i]];
  }
}

/** Flat YAML: `key: scalar`, `key:` followed by `  - item` lines, or `key: []`. */
function parseBlock(block) {
  const entry = {};
  let listKey = null;
  for (const line of block.split(/\r?\n/)) {
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && listKey) {
      entry[listKey].push(item[1].trim());
      continue;
    }
    const kv = /^([a-z]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const [, key, value] = kv;
    if (value === '' || value === '[]') {
      entry[key] = [];
      listKey = value === '' ? key : null;
    } else {
      entry[key] = value === 'null' ? null : value;
      listKey = null;
    }
  }
  return entry;
}

const entries = new Map();
const programFiles = fs.readdirSync(roadmapDir).filter((f) => /^\d\d-.*\.md$/.test(f)).sort();
for (const file of [...programFiles, '../../DONE.md']) {
  const text = fs.readFileSync(path.join(roadmapDir, file), 'utf8');
  for (const match of text.matchAll(/```yaml roadmap\r?\n([\s\S]*?)```/g)) {
    const entry = parseBlock(match[1]);
    const where = `${file} ${entry.id ?? '(no id)'}`;
    const prefix = /^([A-Z]+)-\d{2}$/.exec(entry.id ?? '')?.[1];
    if (!prefix || !(prefix in PROGRAMS)) {
      fail(where, `id must be PREFIX-nn with a prefix from ${Object.keys(PROGRAMS).join(', ')}`);
      continue;
    }
    if ((file === '../../DONE.md') !== (entry.status === 'done')) {
      fail(where, 'completed entries belong in DONE.md and open entries belong in the program file');
    }
    if (entries.has(entry.id)) fail(where, 'duplicate id');
    if (entry.program !== PROGRAMS[prefix]) fail(where, `program must be \`${PROGRAMS[prefix]}\` for prefix ${prefix}`);
    if (!PRIORITIES.has(entry.priority)) fail(where, `priority \`${entry.priority}\` is not one of ${[...PRIORITIES]}`);
    if (!STATUSES.has(entry.status)) fail(where, `status \`${entry.status}\` is not one of ${[...STATUSES]}`);
    if (entry.status === 'blocked' && !entry.blocker) fail(where, 'is blocked but names no blocker');
    if (entry.status !== 'blocked' && entry.blocker) fail(where, 'names a blocker but is not `blocked`');
    entries.set(entry.id, entry);
  }
}

// Every parsed entry's status, keyed by id in sorted order — the shape of the ledger file.
const statusById = Object.fromEntries([...entries.keys()].sort().map((id) => [id, entries.get(id).status]));

function checkLedger() {
  if (!fs.existsSync(LEDGER_PATH)) {
    fail(`docs/roadmap/${LEDGER_FILE}`, `is missing. Run \`${WRITE_LEDGER_COMMAND}\` and commit it`);
    return;
  }
  const ledger = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'));
  const changes = [];
  for (const id of [...new Set([...Object.keys(ledger), ...Object.keys(statusById)])].sort()) {
    if (!(id in statusById)) changes.push(`${id}: removed (was ${ledger[id]})`);
    else if (!(id in ledger)) changes.push(`${id}: added (${statusById[id]})`);
    else if (ledger[id] !== statusById[id]) changes.push(`${id}: ${ledger[id]} → ${statusById[id]}`);
  }
  if (changes.length > 0) {
    fail(`docs/roadmap/${LEDGER_FILE}`, `statuses changed:\n    ${changes.join('\n    ')}\n` +
      `  If intended, run \`${WRITE_LEDGER_COMMAND}\` and commit the ledger with the change`);
  }
}

// Overall counts, shared by the published sentences below and the closing summary.
const counts = new Map([...STATUSES].map((status) => [status, 0]));
for (const { status } of entries.values()) counts.set(status, (counts.get(status) ?? 0) + 1);
const summary = {
  percent: entries.size ? (100 * counts.get('done') / entries.size).toFixed(1) : '0.0',
  done: counts.get('done'),
  total: entries.size,
  open: entries.size - counts.get('done'),
  inProgress: counts.get('in-progress'),
  blocked: counts.get('blocked'),
  planned: counts.get('planned'),
};

for (const entry of entries.values()) {
  for (const dep of entry.dependencies ?? []) {
    if (!entries.has(dep)) fail(entry.id, `depends on \`${dep}\`, which does not exist`);
  }
}

// A dependency loop can never be scheduled. Depth-first with the current trail.
const settled = new Set();
function visit(id, trail) {
  if (settled.has(id) || !entries.has(id)) return;
  if (trail.includes(id)) {
    fail(id, `dependency cycle ${[...trail.slice(trail.indexOf(id)), id].join(' → ')}`);
    return;
  }
  for (const dep of entries.get(id).dependencies ?? []) visit(dep, [...trail, id]);
  settled.add(id);
}
for (const id of entries.keys()) visit(id, []);

// The execution order: a table under "Immediate execution order", ranked 1..N, citing real ids.
const roadmapText = fs.readFileSync(path.join(repoRoot, 'ROADMAP.md'), 'utf8');
// Reconcile each published program percentage with its open and archived entries.
for (const [prefix, program] of Object.entries(PROGRAMS)) {
  const row = roadmapText.split(/\r?\n/).find((line) => line.startsWith(`| ${prefix} —`));
  const fields = row?.split('|').map((field) => field.trim());
  const programEntries = [...entries.values()].filter((entry) => entry.program === program);
  const total = programEntries.length;
  const done = programEntries.filter((entry) => entry.status === 'done').length;
  const openP0 = programEntries.filter((entry) => entry.priority === 'P0' && entry.status !== 'done').length;
  if (!total || fields?.[4] !== String(openP0) || fields[5] !== `${done} / ${total}` ||
      fields[6] !== `${(100 * done / total).toFixed(1)}%`) {
    fail('ROADMAP.md', `${prefix} program totals disagree with its entries`);
  }
}
// The headline acceptance sentence, as published in each file. Capture groups, in order:
// percent, done, total, open, in progress, blocked, planned.
const s = summary;
const summaryValues = [s.percent, s.done, s.total, s.open, s.inProgress, s.blocked, s.planned].map(String);
const publishedSentences = [
  {
    file: 'ROADMAP.md',
    text: roadmapText,
    pattern: /(\d+\.\d)% \((\d+) of (\d+) program entries\)\.\*\*.*?Of the (\d+) open entries, (\d+) are in progress, (\d+) are blocked and (\d+) are planned/,
    expected: `${s.percent}% (${s.done} of ${s.total} program entries).** … Of the ${s.open} open entries, ` +
      `${s.inProgress} are in progress, ${s.blocked} are blocked and ${s.planned} are planned`,
  },
  {
    file: 'README.md',
    text: fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8'),
    pattern: /\*\*(\d+\.\d)%\*\* \((\d+) of (\d+)\)\. Of the (\d+) open entries, (\d+) are in progress, (\d+) blocked and (\d+) planned/,
    expected: `**${s.percent}%** (${s.done} of ${s.total}). Of the ${s.open} open entries, ` +
      `${s.inProgress} are in progress, ${s.blocked} blocked and ${s.planned} planned`,
  },
];
for (const { file, text, pattern, expected } of publishedSentences) {
  const found = pattern.exec(text)?.slice(1);
  if (!found) fail(file, `has no acceptance sentence; expected "${expected}"`);
  else if (found.some((value, i) => value !== summaryValues[i])) {
    fail(file, `acceptance sentence disagrees with the entries; expected "${expected}"`);
  }
}

const orderStart = roadmapText.search(/^## Immediate execution order/m);
if (orderStart < 0) {
  fail('ROADMAP.md', 'has no "## Immediate execution order" section');
} else {
  const afterHeading = roadmapText.slice(orderStart).split(/\r?\n/).slice(1);
  const nextHeading = afterHeading.findIndex((l) => l.startsWith('## '));
  const rows = nextHeading < 0 ? afterHeading : afterHeading.slice(0, nextHeading);
  const ranks = [];
  for (const row of rows) {
    const rank = /^\|\s*(\d+)\s*\|/.exec(row)?.[1];
    if (!rank) continue;
    ranks.push(Number(rank));
    const ids = row.match(/\b[A-Z]+-\d{2}\b/g) ?? [];
    if (ids.length === 0) fail(`ROADMAP.md rank ${rank}`, 'cites no entry id');
    for (const id of ids) {
      const entry = entries.get(id);
      if (!entry) fail(`ROADMAP.md rank ${rank}`, `unknown entry ${id}`);
      else if (entry.status === 'done') fail(`ROADMAP.md rank ${rank}`, `${id} is already complete`);
    }
  }
  if (ranks.length === 0 || ranks.some((r, i) => r !== i + 1)) {
    fail('ROADMAP.md', `execution order ranks must run 1..N without a gap (found ${ranks.join(', ') || 'none'})`);
  }
}

// Every top-level gap line is addressable.
const gapIds = new Set();
const gapPrefixPattern = new RegExp(`^- \`(${GAP_PREFIXES.join('|')})-G(\\d{3})\` `);
const { text: gapText, lineOffset } = roadmapGaps(roadmapText);
for (const [lineNumber, line] of unfenced(gapText)) {
  if (!line.startsWith('- ')) continue;
  const id = gapPrefixPattern.exec(line);
  if (!id) {
    fail(`ROADMAP.md:${lineOffset + lineNumber}`, `entry has no \`PROGRAM-Gnnn\` id (${GAP_PREFIXES.join(', ')})`);
    continue;
  }
  const key = `${id[1]}-G${id[2]}`;
  if (gapIds.has(key)) fail(`ROADMAP.md:${lineOffset + lineNumber}`, `duplicate gap id ${key}`);
  gapIds.add(key);
}
if (!gapIds.size) fail('ROADMAP.md', 'the Consolidated Gap Register has no entries');

const writeLedger = process.argv.includes(WRITE_LEDGER_FLAG);
if (!writeLedger) checkLedger();
if (problems.length > 0) {
  console.error('Roadmap entries:\n');
  for (const p of problems) console.error(`  ${p}`);
  console.error(`\n${problems.length} problem(s). See scripts/check-roadmap-entries.mjs.`);
  process.exit(1);
}
if (writeLedger) {
  fs.writeFileSync(LEDGER_PATH, `${JSON.stringify(statusById, null, 2)}\n`);
  console.log(`check-roadmap-entries: wrote ${entries.size} statuses to docs/roadmap/${LEDGER_FILE}.`);
}
console.log(`check-roadmap-entries: OK (${summary.done}/${summary.total} accepted, ${summary.percent}%. ` +
  `${summary.inProgress} in progress, ${summary.blocked} blocked, ${summary.planned} planned. ` +
  `${gapIds.size} gap entries.)`);
