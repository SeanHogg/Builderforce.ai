import { describe, expect, it } from 'vitest';
import { classifyWebEgress as fromCloudWeb } from './cloudWeb';
import { classifyWebEgress } from './cloudWebEgress';

describe('cloudWebEgress', () => {
  it('cloudWeb re-exports the one egress classifier (no second copy)', () => {
    expect(fromCloudWeb).toBe(classifyWebEgress);
  });

  it('allows a public https URL and refuses private, metadata, loopback and non-http targets', () => {
    expect(classifyWebEgress('https://example.com/docs')).toBeNull();
    expect(classifyWebEgress('http://169.254.169.254/latest')).toMatch(/private\/loopback\/link-local/);
    expect(classifyWebEgress('http://localhost:3000')).toMatch(/loopback\/metadata host/);
    expect(classifyWebEgress('http://db.internal/x')).toMatch(/internal-network hostname/);
    expect(classifyWebEgress('ftp://example.com/x')).toMatch(/not allowed/);
    expect(classifyWebEgress('not a url')).toMatch(/not a valid absolute URL/);
  });

  it('judges the address an IPv4-mapped IPv6 literal wraps, in both spellings', () => {
    expect(classifyWebEgress('http://[::ffff:169.254.169.254]/')).toMatch(/maps to a private/);
    expect(classifyWebEgress('http://[::ffff:a9fe:a9fe]/')).toMatch(/maps to a private/);
    expect(classifyWebEgress('http://[::1]/')).toMatch(/IPv6 loopback/);
    expect(classifyWebEgress('http://[fd00::1]/')).toMatch(/unique-local/);
  });
});
