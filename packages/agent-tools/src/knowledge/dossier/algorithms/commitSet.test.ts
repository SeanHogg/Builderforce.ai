import { describe, expect, it } from 'vitest';
import { commit } from '../fixtures.test-util.js';
import { authorIdOf, touching } from './commitSet.js';

describe('commit set', () => {
    it('keeps the touching commits newest first and identifies authors by lower-cased email', () => {
        const old = commit('2026-01-01', 'Ann', ['a']);
        const recent = commit('2026-02-01', 'bob', ['a']);
        expect(touching([old, commit('2026-03-01', 'c', ['z']), recent], ['a'])).toEqual([recent, old]);
        expect(authorIdOf(old)).toBe('ann@x.test');
        expect(authorIdOf({ at: old.at, paths: [], fileCount: 0 })).toBeUndefined();
    });
});
