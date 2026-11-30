import { describe, expect, it } from 'vitest';
import { hostJournalLines, JOURNAL_LINES, scheduleLine } from './scheduleDiagnosticLines';

const base = { keep: 'night', stored: 'none', memento: false, trusted: false, armed: 'none' as const, noRepository: true };

describe('scheduleLine', () => {
    it('says so when no schedule runs in this window', () => {
        expect(scheduleLine({ active: false })).toBe('schedule: not running in this window');
    });

    it('prints the last save (with its error) and the last trigger', () => {
        const line = scheduleLine({
            ...base,
            lastSet: { keep: 'night', at: Date.UTC(2026, 10, 29), error: 'quota' },
            lastTrigger: { at: Date.UTC(2026, 10, 29, 2), kind: 'night', outcome: 'skipped-late' },
        });
        expect(line).toBe('schedule: active=true keep=night stored=none armed=none trusted=false noRepository=true memento=false '
            + 'lastSet=night@2026-11-29T00:00:00.000Z error=quota lastTrigger=night:skipped-late@2026-11-29T02:00:00.000Z');
    });
});

describe('hostJournalLines', () => {
    it('is empty for an absent host or a host that reports neither', () => {
        expect(hostJournalLines(undefined)).toEqual([]);
        expect(hostJournalLines(null)).toEqual([]);
        expect(hostJournalLines({})).toEqual([]);
    });

    it('lists only the newest lines, indented', () => {
        const journal = Array.from({ length: JOURNAL_LINES + 5 }, (_, i) => `line ${i}`);
        const lines = hostJournalLines({ journal });
        expect(lines[0]).toBe(`host journal (newest ${JOURNAL_LINES}):`);
        expect(lines).toHaveLength(JOURNAL_LINES + 1);
        expect(lines.at(-1)).toBe(`  line ${JOURNAL_LINES + 4}`);
    });
});
