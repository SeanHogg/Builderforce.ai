import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * regression: the api no longer talks to Cloudflare for SaaS (HOST-G016, user decision 2026-12-18).
 *
 * On the $0 platform there is no Cloudflare for SaaS, so a platform-hosted custom domain could only
 * ever park at "issuing certificate". The client, its secret, the claim/verify/release lifecycle and
 * its sweep are deleted; custom domains are "coming soon" with the demand counted
 * (`customDomainInterest.ts`). This reads every source file under `api/src` as text and fails if any
 * of it comes back.
 */

const API_SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const THIS_FILE = fileURLToPath(import.meta.url);

const FORBIDDEN: Array<[string, RegExp]> = [
  ['the Cloudflare custom-hostnames API', /custom_hostnames/],
  ['the Cloudflare for SaaS token', /CLOUDFLARE_SAAS_API_TOKEN/],
  ['the Cloudflare for SaaS client', /cloudflareHostnameClient/],
  ['the retired lifecycle', /\b(?:claimCustomDomain|verifyCustomDomain|releaseCustomDomain|runCustomDomainSweep)\b/],
  ['the retired module', /ide\/customDomain['"]|from ['"]\.\/customDomain['"]/],
  ['the retired lazy operation', /['"]custom-domains['"]/],
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(full);
    return /\.(?:ts|tsx|mts|cts)$/.test(entry.name) && full !== THIS_FILE ? [full] : [];
  });
}

describe('regression: no Cloudflare for SaaS custom-domain code in the api (HOST-G016)', () => {
  const files = sourceFiles(API_SRC);

  it('scans the api source', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it.each(FORBIDDEN)('nothing references %s', (_what, pattern) => {
    const offenders = files.filter((file) => pattern.test(readFileSync(file, 'utf8'))).map((file) => path.relative(API_SRC, file));
    expect(offenders).toEqual([]);
  });
});
