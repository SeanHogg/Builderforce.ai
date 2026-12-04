import { describe, expect, it } from 'vitest';
import { commit } from '../fixtures.test-util.js';
import { doa, fileAuthors, truckFactor } from './truckFactor.js';

describe('degree of authorship', () => {
    it('follows the published formula', () => {
        expect(doa(1, 2, 3)).toBeCloseTo(3.293 + 1.098 + 0.328 - 0.321 * Math.log(4));
    });

    it('removes top authors until more than half of four files have none', () => {
        const history = [
            commit('2026-01-01', 'ann', ['a', 'b', 'c'], { added: ['a', 'b', 'c'] }),
            commit('2026-01-02', 'bob', ['d'], { added: ['d'] }),
        ];
        expect(fileAuthors(history, ['a', 'd']).get('d')).toEqual(new Set(['bob@x.test']));
        expect(truckFactor(history, ['a', 'b', 'c', 'd'])).toEqual({ count: 1, people: ['ann'] });
        expect(truckFactor([], ['a'])).toEqual({ count: 0, people: [] });
    });
});
