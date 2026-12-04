import { describe, expect, it } from 'vitest';
import { parseCommitSubject } from './commitIntent.js';

describe('parseCommitSubject', () => {
    it('reads the conventional type, scope, breaking mark and tickets', () => {
        expect(parseCommitSubject('feat(billing)!: tax BIL-3 (#12)')).toEqual({ type: 'feat', scope: 'billing', breaking: true, tickets: ['BIL-3', '#12'], isFix: false });
        expect(parseCommitSubject('Fixed a crash')).toEqual({ breaking: false, tickets: [], isFix: true });
    });
});
