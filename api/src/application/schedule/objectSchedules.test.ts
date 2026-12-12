import { describe, expect, it } from 'vitest';
import { dueAt, nextDue, objectSchedulesNeedArming, objectSchedulesOf, readObjectSchedule, type SchedulePlan } from './objectSchedules';
import { nextScheduledRun, type SessionSchedule } from './sessionSchedule';

const hourly: SessionSchedule = { enabled: true, everyMinutes: 60, timezone: 'UTC' };
const quarter: SessionSchedule = { enabled: true, everyMinutes: 15, timezone: 'UTC' };
const noon = new Date('2026-12-14T12:00:00Z'); // a Monday

describe('readObjectSchedule', () => {
  it('reads an enabled card schedule in the given zone and titles it', () => {
    const read = readObjectSchedule('o1', { title: ' Weekly digest ', schedule: { enabled: true, everyMinutes: 30, weekdaysOnly: true } }, 'Europe/Paris');
    expect(read).toMatchObject({ objectId: 'o1', title: 'Weekly digest', schedule: { enabled: true, everyMinutes: 30, weekdaysOnly: true, timezone: 'Europe/Paris' } });
  });
  it('ignores off, absent, malformed and cron-carrying shapes', () => {
    expect(readObjectSchedule('o', { schedule: { enabled: false, everyMinutes: 15 } }, 'UTC')).toBeNull();
    expect(readObjectSchedule('o', { title: 'x' }, 'UTC')).toBeNull();
    expect(readObjectSchedule('o', null, 'UTC')).toBeNull();
    expect(readObjectSchedule('o', { schedule: { enabled: true, everyMinutes: 15, cron: '* * * * *' } }, 'UTC')?.schedule.cron).toBeUndefined();
  });
  it('falls back to the id for a title and a legal interval for a bad one', () => {
    const read = readObjectSchedule('o9', { schedule: { enabled: true, everyMinutes: 7 } }, 'UTC');
    expect(read?.title).toBe('o9');
    expect(read?.schedule.everyMinutes).toBe(60);
  });
});

describe('objectSchedulesOf', () => {
  it('keeps only the rows with an enabled schedule', () => {
    const found = objectSchedulesOf([
      { id: 'a', content: { schedule: { enabled: true, everyMinutes: 15 } } },
      { id: 'b', content: { schedule: { enabled: false, everyMinutes: 15 } } },
      { id: 'c', content: null },
    ], 'UTC');
    expect(found.map((entry) => entry.objectId)).toEqual(['a']);
  });
});

describe('objectSchedulesNeedArming', () => {
  const on = (id: string, everyMinutes = 15) => ({ id, content: { schedule: { enabled: true, everyMinutes } } });
  it('regression: a save that turns an object schedule on, or changes it, arms the alarm', () => {
    expect(objectSchedulesNeedArming([{ id: 'a', content: {} }], [on('a')])).toBe(true);
    expect(objectSchedulesNeedArming([on('a', 15)], [on('a', 60)])).toBe(true);
  });
  it('an autosave that changed nothing about schedules does not touch the alarm', () => {
    expect(objectSchedulesNeedArming([on('a'), { id: 'b', content: { title: 'x' } }], [on('a'), { id: 'b', content: { title: 'y' } }])).toBe(false);
  });
  it('a schedule switched off needs no call (the next wake disarms)', () => {
    expect(objectSchedulesNeedArming([on('a')], [{ id: 'a', content: { schedule: { enabled: false, everyMinutes: 15 } } }])).toBe(false);
  });
});

describe('nextDue', () => {
  const objectPlan = (...entries: [string, SessionSchedule][]): SchedulePlan => ({
    session: null,
    objects: entries.map(([objectId, schedule]) => ({ objectId, title: objectId, schedule })),
  });

  it('regression: an enabled object schedule arms the clock even with no session schedule', () => {
    const due = nextDue(objectPlan(['card', quarter]), noon);
    expect(due).not.toBeNull();
    expect(due?.at.toISOString()).toBe('2026-12-14T12:15:00.000Z');
    expect(due?.sessionDue).toBe(false);
    expect(due?.objectIds).toEqual(['card']);
  });
  it('is null when nothing is scheduled', () => {
    expect(nextDue({ session: null, objects: [] }, noon)).toBeNull();
    expect(nextDue({ session: { ...hourly, enabled: false }, objects: [] }, noon)).toBeNull();
  });
  it('takes the earliest across the session and every object, and lists everything due at that instant', () => {
    const plan: SchedulePlan = {
      session: hourly,
      objects: [
        { objectId: 'fast', title: 'fast', schedule: quarter },
        { objectId: 'hourly', title: 'hourly', schedule: hourly },
      ],
    };
    const first = nextDue(plan, noon);
    expect(first?.at.toISOString()).toBe('2026-12-14T12:15:00.000Z');
    expect(first?.sessionDue).toBe(false);
    expect(first?.objectIds).toEqual(['fast']);
    const onTheHour = nextDue(plan, new Date('2026-12-14T12:45:00Z'));
    expect(onTheHour?.at.toISOString()).toBe('2026-12-14T13:00:00.000Z');
    expect(onTheHour?.sessionDue).toBe(true);
    expect(onTheHour?.objectIds).toEqual(['fast', 'hourly']);
  });
  it('the session schedule alone behaves as before', () => {
    const due = nextDue({ session: hourly, objects: [] }, noon);
    expect(due?.at.getTime()).toBe(nextScheduledRun(hourly, noon)?.getTime());
    expect(due).toMatchObject({ sessionDue: true, objectIds: [] });
  });
});

describe('dueAt', () => {
  it('names the clocks that fire at a given instant, regardless of when the alarm actually woke', () => {
    const plan: SchedulePlan = { session: hourly, objects: [{ objectId: 'q', title: 'q', schedule: quarter }] };
    expect(dueAt(plan, new Date('2026-12-14T13:00:00Z'))).toMatchObject({ sessionDue: true, objectIds: ['q'] });
    expect(dueAt(plan, new Date('2026-12-14T13:30:00Z'))).toMatchObject({ sessionDue: false, objectIds: ['q'] });
    expect(dueAt(plan, new Date('2026-12-14T13:07:00Z'))).toMatchObject({ sessionDue: false, objectIds: [] });
  });
});
