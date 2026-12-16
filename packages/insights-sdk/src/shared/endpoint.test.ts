import { describe, expect, it } from 'vitest';
import { DEFAULT_API_BASE, normalizeEndpoint } from './endpoint';

describe('normalizeEndpoint', () => {
  it('falls back to the default API base for a missing or blank endpoint', () => {
    expect(normalizeEndpoint(undefined)).toBe(DEFAULT_API_BASE);
    expect(normalizeEndpoint('   ')).toBe(DEFAULT_API_BASE);
    expect(normalizeEndpoint('')).toBe(DEFAULT_API_BASE);
  });

  it('uses the caller-supplied fallback instead', () => {
    expect(normalizeEndpoint(undefined, 'https://x.test/api/feedback-ingest')).toBe('https://x.test/api/feedback-ingest');
  });

  it('trims trailing slashes and whitespace', () => {
    expect(normalizeEndpoint(' https://api.x.dev/api/quality-ingest/// ')).toBe('https://api.x.dev/api/quality-ingest');
  });

  it('strips a mistakenly-included /submit', () => {
    expect(normalizeEndpoint('https://api.x.dev/api/feedback-ingest/submit/')).toBe('https://api.x.dev/api/feedback-ingest');
  });

  it('the default is the Builderforce API origin', () => {
    expect(DEFAULT_API_BASE).toBe('https://api.builderforce.ai');
  });
});
