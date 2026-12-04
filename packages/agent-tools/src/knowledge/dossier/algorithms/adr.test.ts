import { describe, expect, it } from 'vitest';
import { isAdrPath, parseAdr } from './adr.js';

describe('decision records', () => {
    it('knows a record by folder, or by number and headings', () => {
        expect(isAdrPath('docs/adr/x.md')).toBe(true);
        expect(isAdrPath('docs/0001-x.md')).toBe(false);
        expect(isAdrPath('docs/0001-x.md', '## Status\nok')).toBe(true);
        expect(isAdrPath('docs/adr/x.ts')).toBe(false);
    });

    it('parses Nygard and MADR', () => {
        expect(parseAdr('# 2. Use SQL\n\n## Status\nAccepted\n\n## Context\nWhy\n\n## Decision\nSQL')).toEqual({ title: 'Use SQL', status: 'Accepted', context: 'Why', decision: 'SQL' });
        expect(parseAdr('---\nstatus: proposed\ndate: 2026-01-01\n---\n# T\n## Context and Problem Statement\nP\n## Decision Outcome\nO'))
            .toEqual({ title: 'T', status: 'proposed', date: '2026-01-01', context: 'P', decision: 'O' });
        expect(parseAdr('# Just a note')).toBeUndefined();
    });
});
