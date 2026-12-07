#!/usr/bin/env node
/**
 * The vendor-fact rule for comparison content (docs/specs/reach.md › Design — Marketing claims review process, Release gate rule 6).
 *
 * Comparison copy is criteria-first. A sentence that states a vendor-specific
 * fact — a price or currency amount, a percentage, a user/customer count, a
 * version number — is allowed only with a sourced record in
 * `COMPARE_VENDOR_FACT_SOURCES` (data: frontend/src/lib/content/compareVendorFactSources.json):
 * `{ key, source, observed, reviewer, reviewBy }`, where `reviewBy` is at most
 * 30 days after `observed`. An expired `reviewBy` fails.
 *
 * Scope is by PATTERN, so new vendors and new leaves are covered without a list:
 *   - every string under `compare.competitors.<vendor>.*` (leaf narratives), and
 *   - every vendor cell `compare.arenas.<arena>.categories.N.rows.M.values.<vendor>`
 *     except the Builderforce column (`values.builderforce`), which describes this
 *     product, not a vendor.
 * All five locale catalogs are scanned; a record's `key` covers every locale.
 *
 * Vendor PRICES are data, not copy: `competitorPricing.json` rows (docs/specs/zero-cost-platform.md §9.1)
 * carry the same stamp and the same expiry rule, and no number appears in catalog text. Re-checking a
 * price is a PR editing a row's `observed` and `reviewBy`; the `compare-price-review` operation lists the
 * rows due within 7 days. The JSON is the only input, so CI is the whole enforcement.
 *
 * Counts that describe Builderforce itself ("seven roles") are spelled-out words
 * or sit in the Builderforce column, and none of the patterns below match words.
 *
 * Run via `npm run check:compare-vendor-facts`; wired into `npm run check`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MESSAGES = path.join(ROOT, 'src', 'i18n', 'messages');
const SOURCES_JSON = path.join(ROOT, 'src', 'lib', 'content', 'compareVendorFactSources.json');
// The competitor price data is owned by `packages/compare-pricing`; the env override lets the guard's own tests point at a fixture.
const PRICING_JSON = process.env.COMPETITOR_PRICING_JSON ?? path.join(ROOT, '..', 'packages', 'compare-pricing', 'src', 'competitorPricing.json');
const LOCALES = ['en', 'zh', 'es', 'fr', 'de'];
const MAX_REVIEW_DAYS = 30;
const DAY_MS = 86_400_000;

const failures = [];
const fail = (message) => failures.push(message);
let priceRowCount = 0;

/** A vendor fact: price/currency, percentage, per-unit rate, version, or audience count. */
const FACT_PATTERNS = [
  ['price', /[$€£¥]\s?\d|\d\s?[$€£¥]|\d\s?(?:USD|EUR|GBP|美元|欧元|元|dollars?|dólares|euros?|dollar)\b/iu],
  ['rate', /\d\s?\/\s?(?:mo|month|seat|user|yr|year|Monat|mes|mois)\b|\bper\s+(?:seat|user|month)\b/iu],
  ['percentage', /\d\s?%/u],
  ['version', /\bv\d+(?:\.\d+)*\b|\bversion\s+\d/iu],
  ['count', /\d[\d,.]*\s?[kKmM]?\+?\s*(?:users|developers|customers|companies|stars|utilisateurs|usuarios|Nutzer|用户|开发者)/iu],
];

function flatten(node, prefix = '') {
  if (node === null || typeof node !== 'object') return [[prefix, node]];
  return Object.entries(node).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k));
}

/** Is this catalog key a vendor surface (leaf narrative or a vendor's matrix cell)? */
function isVendorSurface(key) {
  if (/^compare\.competitors\.[^.]+\./.test(key)) return true;
  const cell = key.match(/^compare\.arenas\.[^.]+\.categories\.\d+\.rows\.\d+\.values\.([^.]+)$/);
  return Boolean(cell) && cell[1] !== 'builderforce';
}

function isSourceUrl(value) {
  const url = URL.canParse(value) ? new URL(value) : null;
  return url?.protocol === 'https:' && value.startsWith('https://') && !url.username && !url.password;
}

function utcDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return NaN;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return NaN;
  return new Date(timestamp).toISOString().slice(0, 10) === value ? timestamp : NaN;
}

// ── the sourced records, read directly from the JSON data file ─────────────
// Expiry deliberately fails CI on the `reviewBy` date (consistent with
// MARKETING_CLAIMS): a stale vendor fact must be re-observed or rewritten.
/** Read a JSON array file. A missing file is `[]` only when `optional`; a malformed one always fails. */
function readRecords(file, tag, { optional = false } = {}) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(parsed)) throw new Error('top level must be an array');
    return parsed;
  } catch (err) {
    if (optional && err.code === 'ENOENT') return [];
    fail(`[${tag}] ${path.basename(file)} could not be read: ${err.message}`);
    return [];
  }
}

/**
 * The source stamp every record carries — key, https source, observed, reviewer,
 * reviewBy (at most 30 days after observed, and not yet passed). ONE rule for the
 * vendor-fact records and the price rows.
 */
function checkStamp(raw, tag) {
  const field = (name) => (typeof raw?.[name] === 'string' ? raw[name] : undefined);
  const rec = {
    key: field('key'), source: field('source'), observed: field('observed'),
    reviewer: field('reviewer'), reviewBy: field('reviewBy'),
  };
  const label = rec.key ?? '(record without key)';
  for (const f of ['key', 'source', 'observed', 'reviewer', 'reviewBy']) {
    if (!rec[f]) fail(`[${tag}] ${label}: \`${f}\` is missing.`);
  }
  if (rec.source && !isSourceUrl(rec.source)) fail(`[${tag}] ${label}: source must be an https:// primary-source URL.`);
  const observed = utcDay(rec.observed);
  const reviewBy = utcDay(rec.reviewBy);
  if (rec.observed && Number.isNaN(observed)) fail(`[${tag}] ${label}: observed is not an ISO date.`);
  if (rec.reviewBy && Number.isNaN(reviewBy)) fail(`[${tag}] ${label}: reviewBy is not an ISO date.`);
  if (!Number.isNaN(observed) && !Number.isNaN(reviewBy)) {
    if (reviewBy - observed > MAX_REVIEW_DAYS * DAY_MS) {
      fail(`[${tag}] ${label}: reviewBy is more than ${MAX_REVIEW_DAYS} days after observed.`);
    }
    if (reviewBy < observed) fail(`[${tag}] ${label}: reviewBy is before observed.`);
    if (reviewBy < Date.now()) {
      fail(`[expired] ${label}: reviewBy ${rec.reviewBy} has passed — re-observe the source${tag === 'pricing' ? ' and confirm or change the price in competitorPricing.json' : ' or rewrite the copy criteria-first'}.`);
    }
  }
  return { rec, label };
}

const records = new Map();
for (const raw of readRecords(SOURCES_JSON, 'sources')) {
  const { rec, label } = checkStamp(raw, 'sources');
  if (rec.key) {
    if (records.has(rec.key)) fail(`[sources] ${label}: duplicate source record.`);
    records.set(rec.key, rec);
  }
}

// ── the vendor PRICES (competitorPricing.json) ─────────────────────────────
// Same stamp and same expiry rule. The file lives in `packages/compare-pricing` and is the
// ONLY source: re-checking a price is a PR that edits a row's `observed` and `reviewBy`
// (the `compare-price-review` operation lists what is due and links each source), so an
// expired row fails CI and a stale price cannot ship. Optional so a checkout without the
// file (the fixture the vendor-fact tests build) is still checked.
const PRICE_UNITS = ['dollar-credits', 'credits', 'tokens', 'quota', 'requests', 'markup-percent'];
const MARKUP_BASES = ['tokens', 'credit-purchases', 'unified-credits'];
const FREE_ALLOWANCE_BASES = ['usd-month', 'free-model-requests-day'];
const PRICE_NUMBERS = ['entryMonthlyUsd', 'entryYearlyMonthlyUsd', 'teamSeatMonthlyUsd', 'teamMinimum', 'markupPercent'];
const priceKeys = new Set();
for (const raw of readRecords(PRICING_JSON, 'pricing', { optional: true })) {
  const { rec, label } = checkStamp(raw, 'pricing');
  if (rec.key) {
    if (priceKeys.has(rec.key)) fail(`[pricing] ${label}: duplicate price row.`);
    priceKeys.add(rec.key);
  }
  if (!PRICE_UNITS.includes(raw?.unit)) fail(`[pricing] ${label}: unit must be one of ${PRICE_UNITS.join(', ')}.`);
  for (const name of PRICE_NUMBERS) {
    const value = raw?.[name];
    if (value !== undefined && !(typeof value === 'number' && Number.isFinite(value) && value >= 0)) {
      fail(`[pricing] ${label}: ${name} must be a non-negative number (omit it when the source states none).`);
    }
  }
  if (raw?.markupBasis !== undefined && !MARKUP_BASES.includes(raw.markupBasis)) {
    fail(`[pricing] ${label}: markupBasis must be one of ${MARKUP_BASES.join(', ')}.`);
  }
  if (raw?.freeAllowance !== undefined) {
    const free = raw.freeAllowance;
    if (!(typeof free?.amount === 'number' && Number.isFinite(free.amount) && free.amount > 0) || !FREE_ALLOWANCE_BASES.includes(free?.basis)) {
      fail(`[pricing] ${label}: freeAllowance must be { amount: a positive number, basis: one of ${FREE_ALLOWANCE_BASES.join(', ')} }.`);
    }
  }
  if (raw?.markupPercent !== undefined && raw?.markupBasis === undefined) {
    fail(`[pricing] ${label}: markupPercent needs a markupBasis (what the percentage is charged on).`);
  }
  if (raw?.entryMonthlyUsd === undefined && raw?.markupPercent === undefined && typeof raw?.includedNote !== 'string') {
    fail(`[pricing] ${label}: states no price, markup or terms.`);
  }
}
priceRowCount = priceKeys.size;

// ── the copy ───────────────────────────────────────────────────────────────
const catalogs = LOCALES.map((locale) => {
  const messages = JSON.parse(fs.readFileSync(path.join(MESSAGES, `${locale}.json`), 'utf8'));
  return [locale, flatten(messages.compare ?? {}, 'compare')];
});

let scanned = 0;
const factKeys = new Set();
for (const [locale, entries] of catalogs) {
  for (const [key, value] of entries) {
    if (typeof value !== 'string' || !isVendorSurface(key)) continue;
    scanned += 1;
    const hit = FACT_PATTERNS.find(([, re]) => re.test(value));
    if (!hit) continue;
    factKeys.add(key);
    if (!records.has(key)) {
      fail(
        `[vendor-fact] ${locale}.json \`${key}\` states a vendor ${hit[0]}: ${JSON.stringify(value.slice(0, 140))}\n` +
        '    Rewrite it criteria-first, or add a COMPARE_VENDOR_FACT_SOURCES record (source, observed, reviewer, reviewBy <= observed + 30d).',
      );
    }
  }
}
for (const key of records.keys()) {
  if (!key.startsWith('compare.')) fail(`[sources] ${key}: records cover keys under \`compare.\` only.`);
  else if (!factKeys.has(key)) fail(`[sources] ${key}: no vendor fact is stated at this key any more — remove the record.`);
}

if (failures.length > 0) {
  console.error(`\n❌ check-compare-vendor-facts — ${failures.length} problem(s):\n`);
  for (const message of failures) console.error(`  ${message}\n`);
  process.exit(1);
}
console.log(`✅ check-compare-vendor-facts OK — ${scanned} vendor strings across ${LOCALES.length} locales state no unsourced vendor fact; ${priceRowCount} price rows current.`);
