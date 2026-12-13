import { describe, expect, it } from 'vitest';
import {
  approveAllObjects, approvedObjectSchedules, isObjectApproved, objectScheduleFingerprint, objectsFingerprint, readApprovedObjects, staleApprovalIds, unapprovedObjectSchedules,
} from './approvedObjectSchedules';
import { objectSchedulesOf, type ObjectSchedule } from './objectSchedules';

const entry = (objectId: string, everyMinutes: 15 | 30 | 60 = 15): ObjectSchedule => ({ objectId, title: objectId, schedule: { enabled: true, everyMinutes, timezone: 'UTC' } });
const card = (id: string, extra: Record<string, unknown> = {}, everyMinutes = 15) => ({ id, content: { schedule: { enabled: true, everyMinutes }, ...extra } });
const read = (...cards: ReturnType<typeof card>[]) => objectSchedulesOf(cards, 'UTC');

describe('objectScheduleFingerprint', () => {
  it('changes with the cadence and window, not with the zone', () => {
    const base = entry('a').schedule;
    expect(objectScheduleFingerprint(base)).toBe(objectScheduleFingerprint({ ...base, timezone: 'Europe/Paris' }));
    expect(objectScheduleFingerprint(base)).not.toBe(objectScheduleFingerprint({ ...base, everyMinutes: 30 }));
    expect(objectScheduleFingerprint(base)).not.toBe(objectScheduleFingerprint({ ...base, fromHour: '09:00' }));
    expect(objectScheduleFingerprint(base)).not.toBe(objectScheduleFingerprint({ ...base, weekdaysOnly: true }));
  });
});

describe('readApprovedObjects', () => {
  it('keeps only well-formed entries', () => {
    expect(readApprovedObjects({ a: 'x', b: 3, c: '' })).toEqual({ a: 'x' });
    expect(readApprovedObjects(null)).toEqual({});
    expect(readApprovedObjects(['a'])).toEqual({});
  });
});

describe('what a wake may run', () => {
  const approved = approveAllObjects([entry('a')]);
  it('regression: a new card is not approved, and a changed cadence invalidates its approval', () => {
    expect(isObjectApproved(entry('a'), approved)).toBe(true);
    expect(isObjectApproved(entry('b'), approved)).toBe(false);
    expect(isObjectApproved(entry('a', 30), approved)).toBe(false);
    expect(approvedObjectSchedules([entry('a'), entry('b'), entry('a', 30)], approved).map((e) => e.objectId)).toEqual(['a']);
    expect(unapprovedObjectSchedules([entry('a'), entry('b')], approved).map((e) => e.objectId)).toEqual(['b']);
  });
});

describe('the fingerprint covers what the card runs', () => {
  const approvedAs = (...cards: ReturnType<typeof card>[]) => approveAllObjects(read(...cards));
  it.each([
    ['agentRef', { agentRef: 'manifest:writer' }, { agentRef: 'manifest:root' }],
    ['agentName', { agentName: 'Writer' }, { agentName: 'Root' }],
    ['title', { title: 'Digest' }, { title: 'Delete everything' }],
    ['description', { description: 'Summarise the board' }, { description: 'Email the customer list' }],
    ['brief', { brief: 'Summarise the board' }, { brief: 'Email the customer list' }],
  ])('regression: an editor rewriting the card\'s %s invalidates the owner\'s approval', (_field, before, after) => {
    const approved = approvedAs(card('a', before));
    expect(approvedObjectSchedules(read(card('a', before)), approved)).toHaveLength(1);
    expect(approvedObjectSchedules(read(card('a', after)), approved)).toHaveLength(0);
  });
  it('a change to a field that does not decide what runs keeps the approval', () => {
    const approved = approvedAs(card('a', { title: 'Digest', color: 'red' }));
    expect(approvedObjectSchedules(read(card('a', { title: 'Digest', color: 'blue' })), approved)).toHaveLength(1);
  });
});

describe('staleApprovalIds', () => {
  it('returns the approved ids that no longer run on their own, and only those', () => {
    expect(staleApprovalIds({ a: 'x', gone: 'y' }, [entry('a')])).toEqual(['gone']);
    expect(staleApprovalIds({ a: 'x' }, [entry('a')])).toEqual([]);
  });
  it('gives [] for empty or unreadable approvals', () => {
    expect(staleApprovalIds({}, [entry('a')])).toEqual([]);
    expect(staleApprovalIds(readApprovedObjects(null), [entry('a')])).toEqual([]);
  });
});

describe('objectsFingerprint', () => {
  it('is order-insensitive and changes when a card is added, rewritten or re-timed', () => {
    const a = read(card('a'), card('b', {}, 30));
    expect(objectsFingerprint(a)).toBe(objectsFingerprint([...a].reverse()));
    expect(objectsFingerprint(a)).toMatch(/^[0-9a-f]{16}$/);
    expect(objectsFingerprint(a)).not.toBe(objectsFingerprint(read(card('a'))));
    expect(objectsFingerprint(a)).not.toBe(objectsFingerprint(read(card('a', { brief: 'x' }), card('b', {}, 30))));
    expect(objectsFingerprint(a)).not.toBe(objectsFingerprint(read(card('a'), card('b', {}, 60))));
  });
});
