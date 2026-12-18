import { describe, expect, it } from 'vitest';
import { assertSafeUrl, classifyBlockedHost, isBlockedIpv6, normalizeHost } from './ssrfGuard';

describe('regression: normalizeHost strips EVERY trailing root dot', () => {
  it('treats localhost.. as localhost', () => {
    expect(normalizeHost('localhost..')).toBe('localhost');
    expect(classifyBlockedHost('localhost..')).toBe('name');
    expect(() => assertSafeUrl('http://localhost../', { allowHttp: true })).toThrow(/public host/);
  });
});

describe('regression: IPv6 forms that embed an IPv4 are unwrapped like ::ffff:', () => {
  it('blocks IPv4-compatible ::a.b.c.d and its URL-canonical hex form', () => {
    expect(classifyBlockedHost('::127.0.0.1')).toBe('ipv4-mapped');
    expect(classifyBlockedHost('::7f00:1')).toBe('ipv4-mapped');
    expect(classifyBlockedHost('::a9fe:a9fe')).toBe('ipv4-mapped');
    expect(isBlockedIpv6('::7f00:1')).toBe(true);
    expect(() => assertSafeUrl('http://[::127.0.0.1]/', { allowHttp: true })).toThrow(/public host/);
  });

  it('blocks NAT64 64:ff9b::/96 wrapping a private IPv4', () => {
    expect(classifyBlockedHost('64:ff9b::127.0.0.1')).toBe('ipv4-mapped');
    expect(classifyBlockedHost('64:ff9b::7f00:1')).toBe('ipv4-mapped');
    expect(classifyBlockedHost('64:ff9b::a9fe:a9fe')).toBe('ipv4-mapped');
    expect(isBlockedIpv6('64:ff9b::a00:1')).toBe(true);
    expect(() => assertSafeUrl('http://[64:ff9b::10.0.0.1]/', { allowHttp: true })).toThrow(/public host/);
  });

  it('lets a NAT64 / compatible form wrapping a PUBLIC IPv4 through', () => {
    expect(classifyBlockedHost('64:ff9b::808:808')).toBeNull();
    expect(classifyBlockedHost('::808:808')).toBeNull();
  });

  it('still reads ::1 and :: as loopback, not as an embedded IPv4', () => {
    expect(classifyBlockedHost('::1')).toBe('ipv6-loopback');
    expect(classifyBlockedHost('::')).toBe('ipv6-loopback');
  });

  it('blocks site-local fec0::/10', () => {
    for (const host of ['fec0::1', 'fed0::1', 'fee0::1', 'feff::1']) {
      expect(classifyBlockedHost(host), host).toBe('ipv6-link-local');
      expect(isBlockedIpv6(host), host).toBe(true);
    }
    expect(classifyBlockedHost('2001:4860:4860::8888')).toBeNull();
  });
});

describe('regression: multicast and further IPv4-embedding IPv6 forms are blocked', () => {
  it('blocks ff00::/8 multicast', () => {
    for (const host of ['ff02::1', 'ff0e::1', 'ff00::', 'ffff::1', 'ff05:0:0:0:0:0:0:2']) {
      expect(classifyBlockedHost(host), host).toBe('ipv6-multicast');
      expect(isBlockedIpv6(host), host).toBe(true);
    }
    expect(() => assertSafeUrl('http://[ff02::1]/', { allowHttp: true })).toThrow(/public host/);
    expect(classifyBlockedHost('fe80::1')).toBe('ipv6-link-local');
  });

  it('unwraps the IPv4-translated ::ffff:0:a.b.c.d form', () => {
    expect(classifyBlockedHost('::ffff:0:7f00:1')).toBe('ipv4-mapped');
    expect(classifyBlockedHost('::ffff:0:127.0.0.1')).toBe('ipv4-mapped');
    expect(isBlockedIpv6('::ffff:0:a00:1')).toBe(true);
    expect(classifyBlockedHost('::ffff:0:808:808')).toBeNull();
  });

  it('regression: blocks the whole NAT64 local-use prefix 64:ff9b:1::/48 outright — it is never global', () => {
    expect(classifyBlockedHost('64:ff9b:1:7f00:0:100::')).toBe('ipv6-transition');
    expect(classifyBlockedHost('64:ff9b:1:a9fe:0:a900::')).toBe('ipv6-transition');
    expect(isBlockedIpv6('64:ff9b:1:a00:0:100::')).toBe(true);
    // A tail-placed IPv4 (127.0.0.1 in the last 32 bits) that the old decoder read as a public address.
    expect(classifyBlockedHost('64:ff9b:1:808:0:0:7f00:1')).toBe('ipv6-transition');
    expect(isBlockedIpv6('64:ff9b:1:808:0:0:7f00:1')).toBe(true);
    // Even a "public" embedded IPv4 is refused: what local-use translates to is the network's choice.
    expect(classifyBlockedHost('64:ff9b:1:808:8:800::')).toBe('ipv6-transition');
    expect(() => assertSafeUrl('http://[64:ff9b:1:808:0:0:7f00:1]/', { allowHttp: true })).toThrow(/public host/);
  });

  it('regression: blocks Teredo 2001:0::/32 outright, but not other 2001: space', () => {
    expect(classifyBlockedHost('2001:0:4136:e378:8000:63bf:3fff:fdd2')).toBe('ipv6-transition');
    expect(classifyBlockedHost('2001::7f00:1')).toBe('ipv6-transition');
    expect(isBlockedIpv6('2001:0:53aa:64c:0:0:0:1')).toBe(true);
    expect(() => assertSafeUrl('https://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/')).toThrow(/public host/);
    expect(classifyBlockedHost('2001:4860:4860::8888')).toBeNull();
    expect(classifyBlockedHost('2001:db8::1')).toBeNull();
  });

  it('still decodes the NAT64 WELL-KNOWN prefix 64:ff9b::/96 (global): public passes, private is refused', () => {
    expect(classifyBlockedHost('64:ff9b::7f00:1')).toBe('ipv4-mapped');
    expect(classifyBlockedHost('64:ff9b::808:808')).toBeNull();
  });

  it('unwraps 6to4 2002::/16 from bits 16-48', () => {
    expect(classifyBlockedHost('2002:7f00:1::')).toBe('ipv4-mapped');
    expect(classifyBlockedHost('2002:a9fe:a9fe::1')).toBe('ipv4-mapped');
    expect(isBlockedIpv6('2002:a00:1::')).toBe(true);
    expect(classifyBlockedHost('2002:808:808::')).toBeNull();
    expect(() => assertSafeUrl('http://[2002:7f00:1::]/', { allowHttp: true })).toThrow(/public host/);
  });

  it('reads a single-group tail under :: or 64:ff9b:: as 0.0.hi.lo', () => {
    expect(classifyBlockedHost('::2')).toBe('ipv4-mapped');
    expect(classifyBlockedHost('64:ff9b::1')).toBe('ipv4-mapped');
    expect(isBlockedIpv6('64:ff9b::2')).toBe(true);
    expect(classifyBlockedHost('::1')).toBe('ipv6-loopback');
  });

  it('does not misread an ordinary global IPv6 address', () => {
    expect(classifyBlockedHost('2606:4700::1111')).toBeNull();
    expect(classifyBlockedHost('2001:4860:4860::8888')).toBeNull();
    expect(classifyBlockedHost('1:2:3:4:5:6:7:8')).toBeNull();
  });
});

describe('regression: assertSafeUrl rejects embedded credentials', () => {
  it('refuses a username, a password, or both', () => {
    for (const url of ['https://user@example.com/', 'https://user:pass@example.com/', 'https://:pass@example.com/']) {
      expect(() => assertSafeUrl(url), url).toThrow(/embedded credentials/);
    }
  });

  it('still accepts a plain public URL', () => {
    expect(assertSafeUrl('https://example.com/a@b').hostname).toBe('example.com');
  });
});
