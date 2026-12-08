import { describe, expect, it } from 'vitest';
import { classifyBlockedHost, isBlockedHost, isBlockedIpv4, isBlockedIpv6, normalizeHost, assertSafeUrl } from './ssrfGuard';
import { classifyWebEgress } from '../../application/runtime/cloudWebEgress';
import { normalizeScanTarget } from '../../application/security/WebSecurityScanner';

/** Everything the ORIGINAL ssrfGuard blocked. */
const BLOCKED_BY_SSRF_GUARD = [
  'localhost', 'metadata.google.internal', 'db.local', 'x.internal', 'printer.lan', 'a.localhost',
  '0.0.0.0', '10.1.2.3', '127.0.0.1', '127.9.9.9', '169.254.169.254', '172.16.0.1', '172.31.255.255',
  '192.168.1.1', '100.64.0.1', '100.127.0.1', '224.0.0.1', '240.0.0.1', '255.255.255.255', '300.1.1.1',
  '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1',
  '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:192.168.0.1', '::ffff:169.254.169.254',
];

/** Everything the ORIGINAL cloudWebEgress blocked. */
const BLOCKED_BY_CLOUD_WEB = [
  'localhost', 'metadata', 'metadata.google.internal', 'a.local', 'a.localhost', 'a.internal', 'a.home.arpa',
  '0.1.2.3', '10.0.0.1', '127.0.0.1', '169.254.169.254', '172.20.0.1', '192.168.0.1', '100.64.0.1',
  '192.0.2.1', '192.0.0.8', '198.18.0.1', '198.19.255.255', '224.0.0.1', '255.255.255.255',
  '::1', '::', '0:0:0:0:0:0:0:1', '0:0:0:0:0:0:0:0',
  'fc00::1', 'fd00::1', 'fe80::1', 'fe90::1', 'fea0::1', 'febf::1',
  '::ffff:169.254.169.254', '::ffff:a9fe:a9fe', '::ffff:172.16.0.1', '::ffff:ac10:1', '::ffff:100.64.0.1', '::ffff:c0a8:1',
];

/** Everything the ORIGINAL WebSecurityScanner blocked. */
const BLOCKED_BY_SCANNER = [
  'localhost', 'localhost.localdomain', 'metadata.google.internal', 'a.local', 'a.internal', 'a.localhost',
  '::1', '[::1]', 'fc00::1', 'fd00::1', 'fe80::1', '[fe80::1]', '10.0.0.1', '127.0.0.1', '0.0.0.0',
  '169.254.169.254', '172.16.5.5', '192.168.0.1',
];

describe('ssrfGuard: the one classifier', () => {
  it.each(BLOCKED_BY_SSRF_GUARD)('regression: still blocks %s (blocked by the old ssrfGuard)', (h) => {
    expect(isBlockedHost(h)).toBe(true);
  });

  it.each(BLOCKED_BY_CLOUD_WEB)('regression: still blocks %s (blocked by the old cloudWebEgress)', (h) => {
    expect(isBlockedHost(h)).toBe(true);
    const bracketed = h.includes(':') ? `[${h}]` : h;
    expect(classifyWebEgress(`http://${bracketed}/`)).not.toBeNull();
  });

  it.each(BLOCKED_BY_SCANNER)('regression: still blocks %s (blocked by the old WebSecurityScanner)', (h) => {
    expect(isBlockedHost(h)).toBe(true);
    const target = h.startsWith('[') ? `http://${h}` : h.includes(':') ? `http://[${h}]` : `http://${h}`;
    expect(() => normalizeScanTarget(target)).toThrow();
  });

  it('regression: assertSafeUrl blocks the union through URL canonicalisation (decimal, hex, octal, mapped)', () => {
    for (const u of [
      'https://2130706433/', 'https://0x7f000001/', 'https://0177.0.0.1/', 'https://[::ffff:7f00:1]/',
      'https://[::ffff:a9fe:a9fe]/', 'https://LOCALHOST/', 'https://localhost./', 'https://198.18.0.1/', 'https://192.0.0.1/',
    ]) {
      expect(() => assertSafeUrl(u), u).toThrow();
    }
  });

  it('regression: the egress policy keeps its distinct agent-facing reasons', () => {
    expect(classifyWebEgress('http://localhost/')).toMatch(/loopback\/metadata host/);
    expect(classifyWebEgress('http://a.internal/')).toMatch(/internal-network hostname/);
    expect(classifyWebEgress('http://10.0.0.1/')).toMatch(/private\/loopback\/link-local/);
    expect(classifyWebEgress('http://[::ffff:a9fe:a9fe]/')).toMatch(/maps to a private/);
    expect(classifyWebEgress('http://[fe80::1]/')).toMatch(/link-local IPv6/);
  });

  it('allows public hosts and public IPv4-mapped addresses', () => {
    for (const h of ['example.com', '8.8.8.8', '2606:4700::1111', '::ffff:8.8.8.8']) {
      expect(isBlockedHost(h), h).toBe(false);
    }
    expect(classifyBlockedHost('example.com')).toBeNull();
  });

  it('classifyBlockedHost reports the kind and normalizeHost strips brackets, case and root dot', () => {
    expect(normalizeHost('[::1]')).toBe('::1');
    expect(normalizeHost('LocalHost.')).toBe('localhost');
    expect(classifyBlockedHost('127.0.0.1')).toBe('ipv4');
    expect(classifyBlockedHost('::1')).toBe('ipv6-loopback');
    expect(classifyBlockedHost('fd00::1')).toBe('ipv6-unique-local');
    expect(classifyBlockedHost('fe80::1')).toBe('ipv6-link-local');
    expect(classifyBlockedHost('::ffff:a9fe:a9fe')).toBe('ipv4-mapped');
  });

  it('range helpers cover the rules ported from the egress policy', () => {
    expect(isBlockedIpv4('192.0.2.1')).toBe(true);
    expect(isBlockedIpv4('198.18.0.1')).toBe(true);
    expect(isBlockedIpv4('198.20.0.1')).toBe(false);
    expect(isBlockedIpv6('::ffff:ac10:1')).toBe(true);
    expect(isBlockedIpv6('0:0:0:0:0:0:0:1')).toBe(true);
    expect(isBlockedIpv6('febf::1')).toBe(true);
  });
});

describe('ssrfGuard: IPv6 prefix rules apply to literals only (HOST-G048)', () => {
  it('regression: hostnames starting with fc/fd are allowed', () => {
    for (const h of ['fdic.gov', 'fcbarcelona.com', 'fd.example.com']) {
      expect(isBlockedHost(h)).toBe(false);
      expect(() => assertSafeUrl(`https://${h}/`)).not.toThrow();
    }
  });

  it('regression: IPv6 literals stay blocked', () => {
    for (const h of ['fd00::1', '[fd12:3456::1]', 'fc00::', 'fe80::1', '::ffff:fd00:1']) {
      expect(isBlockedHost(h)).toBe(true);
    }
  });
});

describe('ssrfGuard: hostnames beginning fc/fd and the reserved IPv4 blocks', () => {
  it('regression: classifyWebEgress and isBlockedHost allow fcc.gov, fdic.gov and fd.io', () => {
    for (const h of ['fcc.gov', 'fdic.gov', 'fd.io']) {
      expect(isBlockedHost(h)).toBe(false);
      expect(isBlockedIpv6(h)).toBe(false);
      expect(classifyWebEgress(`https://${h}/`)).toBeNull();
    }
  });

  it('regression: classifyWebEgress still refuses the IPv6 literals', () => {
    for (const h of ['[fd00::1]', '[fc00::]', '[fe80::1]', '[::ffff:fd00:1]']) {
      expect(classifyWebEgress(`https://${h}/`)).not.toBeNull();
    }
  });

  it('regression: 192.0.0.0/16 is no longer blocked wholesale (WordPress.com 192.0.64.0/18)', () => {
    expect(isBlockedIpv4('192.0.78.9')).toBe(false);
    for (const ip of ['192.0.0.8', '192.0.2.1', '198.51.100.1', '203.0.113.1', '198.18.0.1']) {
      expect(isBlockedIpv4(ip)).toBe(true);
    }
  });
});
