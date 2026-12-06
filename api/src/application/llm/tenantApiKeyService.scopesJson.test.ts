import { describe, expect, it } from 'vitest';
import { scopeColumns, storedScopes } from '../shared/scopeList';
import { scopesOfKeyRow } from './tenantApiKeyService';

describe('scopes text -> jsonb (expand step)', () => {
  it('regression: readers prefer the jsonb twin over the legacy text', () => {
    expect(scopesOfKeyRow({ scopes: '["a"]', scopesJson: ['b', 7, 'c'] })).toEqual(['b', 'c']);
  });

  it('regression: a row the backfill could not parse falls back to the text column', () => {
    expect(scopesOfKeyRow({ scopes: '["replay:ingest"]', scopesJson: null })).toEqual(['replay:ingest']);
    expect(scopesOfKeyRow({ scopes: '["replay:ingest"]' })).toEqual(['replay:ingest']);
  });

  it('an unrestricted key (no list in either column) reads as null', () => {
    expect(scopesOfKeyRow({ scopes: null, scopesJson: null })).toBeNull();
    expect(storedScopes('not json', null)).toBeNull();
  });

  it('regression: writers write both columns, filtered to the vocabulary', () => {
    expect(scopeColumns(['a', 'zzz'], ['a', 'b'])).toEqual({ scopes: '["a"]', scopesJson: ['a'] });
    expect(scopeColumns([], ['a'])).toEqual({ scopes: null, scopesJson: null });
    expect(scopeColumns(null, ['a'])).toEqual({ scopes: null, scopesJson: null });
  });
});
