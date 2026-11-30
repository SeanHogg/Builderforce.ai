// @vitest-environment node

import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

const key = 'compare.competitors.example.price';
const guard = new URL('../../scripts/check-compare-vendor-facts.mjs', import.meta.url);
let directory: string;

function utcDay(offset: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function currentSource() {
  return {
    key,
    source: 'https://example.com/pricing',
    observed: utcDay(-1),
    reviewer: 'fixture reviewer',
    reviewBy: utcDay(14),
  };
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'builderforce-vendor-facts-'));
  mkdirSync(join(directory, 'scripts'));
  mkdirSync(join(directory, 'src', 'i18n', 'messages'), { recursive: true });
  mkdirSync(join(directory, 'src', 'lib', 'content'), { recursive: true });
  copyFileSync(guard, join(directory, 'scripts', 'check-compare-vendor-facts.mjs'));
  for (const locale of ['en', 'zh', 'es', 'fr', 'de']) {
    const catalog = { compare: { competitors: { example: { price: 'Plans start at $40.' } } } };
    writeFileSync(join(directory, 'src', 'i18n', 'messages', `${locale}.json`), JSON.stringify(catalog));
  }
});

afterEach(() => rmSync(directory, { recursive: true }));

function run(records: ReturnType<typeof currentSource>[]) {
  writeFileSync(join(directory, 'src', 'lib', 'content', 'compareVendorFactSources.json'), JSON.stringify(records));
  return spawnSync(process.execPath, [join(directory, 'scripts', 'check-compare-vendor-facts.mjs')], { encoding: 'utf8' });
}

it('accepts a current sourced vendor claim in every catalog', () => {
  const result = run([currentSource()]);
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain('5 vendor strings across 5 locales');
});

it('rejects an unsourced numeric vendor claim', () => {
  const result = run([]);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(key);
});

it('rejects malformed source URLs and invalid calendar dates', () => {
  const result = run([{ ...currentSource(), source: 'https://', observed: '2026-02-31' }]);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('source must be an https:// primary-source URL');
  expect(result.stderr).toContain('observed is not an ISO date');
});

it('rejects an expired source record', () => {
  const result = run([{ ...currentSource(), observed: utcDay(-15), reviewBy: utcDay(-1) }]);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('[expired]');
});

it('rejects two source records for the same claim', () => {
  const result = run([currentSource(), currentSource()]);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('duplicate source record');
});
