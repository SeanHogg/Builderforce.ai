import { describe, expect, it } from 'vitest';
import { consolidationIntent } from './consolidationIntent.js';

describe('consolidationIntent', () => {
    it.each([
        'Please consolidate the two token counters',
        'dedupe the retry helpers',
        'De-dupe these',
        'deduplicate the parsers',
        'remove the duplicates in src/util',
        'remove all copies of formatDate',
        'there are duplicate implementations of sleep',
        'Refactor the session module',
        'merge the two loggers into one',
        'make this the single source of truth',
        'keep it DRY',
        'extract a shared helper',
        'unify the error types',
        'we want one implementation of this',
    ])('detects a consolidation task: %s', (text) => {
        expect(consolidationIntent(text).consolidation).toBe(true);
    });

    it.each(['fix the login bug', 'add a button to the settings page', 'write tests for parseDate', '', undefined])('is not a consolidation: %s', (text) => {
        expect(consolidationIntent(text as string | undefined)).toEqual({ consolidation: false, named: [] });
    });

    it('regression: the bare word refactor counts even in a UI task (accepted false positive, documented)', () => {
        expect(consolidationIntent('add a refactor button label').consolidation).toBe(true);
    });

    it('extracts backticked and quoted identifiers and file-like tokens, deduped and sorted', () => {
        const r = consolidationIntent('Consolidate `parseDate` and "formatDate" in src/util/date.ts, also see lib.ts and `parseDate`.');
        expect(r.named).toEqual(['formatDate', 'lib.ts', 'parseDate', 'src/util/date.ts']);
    });

    it('does not mistake plain prose or version numbers for files', () => {
        expect(consolidationIntent('unify things, version 1.2 is fine.').named).toEqual([]);
    });
});
