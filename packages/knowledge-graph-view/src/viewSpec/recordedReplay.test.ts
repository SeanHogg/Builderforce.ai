import { describe, expect, it } from 'vitest';
import { dateValue, localMidnight, nextMoment, recordedModel, replayPeriod, type RecordedRange } from './recordedReplay';

/** Thursday 31 December 2026, 15:30 where the viewer is. */
const NOW = new Date(2026, 11, 31, 15, 30).getTime();
const at = (day: number, hour = 0) => new Date(2026, 11, day, hour).getTime();
const reading = (more: Partial<RecordedRange> = {}): RecordedRange => ({ moments: [], totals: [], partial: false, loading: false, failed: false, ...more });

describe('replayPeriod', () => {
    it('today and this week end now; yesterday is a whole day; a week begins on Monday', () => {
        expect(replayPeriod('today', NOW)).toEqual({ id: 'today', range: { from: at(31), to: NOW } });
        expect(replayPeriod('yesterday', NOW)).toEqual({ id: 'yesterday', range: { from: at(30), to: at(31) } });
        expect(replayPeriod('week', NOW)?.range).toEqual({ from: at(28), to: NOW });
        expect(replayPeriod('week', at(27, 9))?.range.from).toBe(at(21));
    });

    it('a day is the date given, in the viewer\'s own time', () => {
        expect(replayPeriod('day', NOW, '2026-12-05')?.range).toEqual({ from: at(5), to: at(6) });
        expect(replayPeriod('day', NOW, '2026-12-31')?.range).toEqual({ from: at(31), to: NOW });
        expect(dateValue(at(5, 23))).toBe('2026-12-05');
    });

    it('no date, one that is none, or one that has not begun is no period', () => {
        for (const date of [undefined, '', '2026-02-30', '12/05/2026', '2027-01-01']) expect(replayPeriod('day', NOW, date)).toBeUndefined();
    });

    it('counts days by the calendar', () => {
        expect(localMidnight(NOW, 1)).toBe(new Date(2027, 0, 1).getTime());
    });
});

it('the strip is the whole period, whenever its events were', () => {
    const model = recordedModel({ from: 100, to: 1_100 }, reading({ moments: [{ agentId: 'a', ts: 300 }, { agentId: 'a', ts: 500 }], detailFrom: 200 }));
    expect(model).toMatchObject({ start: 100, span: 1_000, session: true, empty: false, detailFrom: 200, lanes: [{ agentId: 'a', from: 300, to: 500 }] });
    expect(recordedModel({ from: 100, to: 1_100 }, reading())).toMatchObject({ start: 100, span: 1_000, lanes: [], session: true });
});

it('the next event is the first after the moment shown', () => {
    const moments = [{ agentId: 'a', ts: 10 }, { agentId: 'b', ts: 10 }, { agentId: 'a', ts: 20 }];
    expect([nextMoment(moments, 0), nextMoment(moments, 10), nextMoment(moments, 20)]).toEqual([10, 20, undefined]);
});
