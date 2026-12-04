import { describe, expect, it } from 'vitest';
import { commit } from '../fixtures.test-util.js';
import { ownershipOf } from './ownership.js';

describe('ownershipOf', () => {
    it('ranks authors by commit share and counts the major contributors', () => {
        const history = [
            ...Array.from({ length: 29 }, (_, i) => commit('2026-01-01', 'ann', ['a'], { sha: `a${i}` })),
            commit('2026-01-02', 'bob', ['a']),
            commit('2026-01-03', 'eve', ['other']),
            { at: '2026-01-04T00:00:00Z', paths: ['a'], fileCount: 1 },
        ];
        const { authors, majors } = ownershipOf(history, ['a']);
        expect(authors.map((a) => [a.name, a.commits])).toEqual([['ann', 29], ['bob', 1]]);
        expect(authors[0]!.share).toBeCloseTo(29 / 30);
        expect(majors).toBe(1);
        expect(ownershipOf([], ['a'])).toEqual({ authors: [], majors: 0 });
    });
});
