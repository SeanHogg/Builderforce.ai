import { describe, expect, it } from 'vitest';
import { scopeColumns, storedScopes } from '../shared/scopeList';
import { scopesOfKeyRow } from './tenantApiKeyService';

describe('scopes_json is the only scope column (migration 1400 dropped the text)', () => {
  it('regression: a key row is read from scopes_json only, non-strings dropped', () => {
    expect(scopesOfKeyRow({ scopesJson: ['b', 7, 'c'] })).toEqual(['b', 'c']);
  });

  it('regression: a legacy `scopes` text on the row is ignored (no text fallback)', () => {
    expect(scopesOfKeyRow({ scopes: '["replay:ingest"]', scopesJson: null } as never)).toBeNull();
    expect(scopesOfKeyRow({ scopes: '["replay:ingest"]' } as never)).toBeNull();
  });

  it('an unrestricted key (no list) reads as null', () => {
    expect(scopesOfKeyRow({ scopesJson: null })).toBeNull();
    expect(scopesOfKeyRow({})).toBeNull();
  });

  it('storedScopes: only an array is a list; anything else reads as "no list"', () => {
    expect(storedScopes(['a', 1])).toEqual(['a']);
    expect(storedScopes('["a"]')).toBeNull();
    expect(storedScopes({})).toBeNull();
    expect(storedScopes(undefined)).toBeNull();
  });

  it('regression: writers write only scopes_json, filtered to the vocabulary', () => {
    expect(scopeColumns(['a', 'zzz'], ['a', 'b'])).toEqual({ scopesJson: ['a'] });
    expect(scopeColumns([], ['a'])).toEqual({ scopesJson: null });
    expect(scopeColumns(null, ['a'])).toEqual({ scopesJson: null });
    expect(scopeColumns(['zzz'], ['a'])).toEqual({ scopesJson: null });
  });
});
