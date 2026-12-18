import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { HOSTING_APEX } from './siteHosting';
import { liveCustomDomain, liveSiteHost } from './siteAddress';

/**
 * HOST-G016 review: a custom hostname that was claimed but never went `active` is not an address.
 * Every builder that hands a site's host out (form endpoints, the backend base URL, ticket emails,
 * replay origins, the coming-soon "live at") goes through `liveSiteHost` / `liveCustomDomain`.
 */

const site = (customDomainStatus: string | null, customDomain: string | null = 'shop.example.com') =>
  ({ subdomain: 'acme', customDomain, customDomainStatus });

describe('liveCustomDomain / liveSiteHost', () => {
  it('regression: a pending_certificate custom domain is not handed out', () => {
    expect(liveCustomDomain(site('pending_certificate'))).toBeNull();
    expect(liveSiteHost(site('pending_certificate'))).toBe(`acme.${HOSTING_APEX}`);
  });

  it.each(['unset', 'pending_dns', 'failed', null])('treats a %s custom domain as not live', (status) => {
    expect(liveSiteHost(site(status))).toBe(`acme.${HOSTING_APEX}`);
  });

  it('uses an active custom domain', () => {
    expect(liveCustomDomain(site('active'))).toBe('shop.example.com');
    expect(liveSiteHost(site('active'))).toBe('shop.example.com');
  });

  it('falls back to the platform host when no custom domain is set', () => {
    expect(liveSiteHost(site('active', null))).toBe(`acme.${HOSTING_APEX}`);
  });
});

describe('regression: no address builder reads customDomain unchecked (HOST-G016)', () => {
  const API_SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : files(full);
    return /\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) ? [full] : [];
  });

  it('builds hosts only through liveSiteHost / liveCustomDomain', () => {
    const UNCHECKED = /\.customDomain\s*\?\?|\$\{\s*\w+\.customDomain\s*\}/;
    const offenders = files(API_SRC)
      .filter((file) => UNCHECKED.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(API_SRC, file));
    expect(offenders).toEqual([]);
  });
});
