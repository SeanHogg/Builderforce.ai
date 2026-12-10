import { describe, expect, it } from 'vitest';
import {
  cronRespectsFloor,
  nextScheduledRun,
  readSessionSchedule,
  scheduleCron,
  scheduleProblem,
  type SessionSchedule,
} from './sessionSchedule';

const schedule = (over: Partial<SessionSchedule> = {}): SessionSchedule => ({ enabled: true, everyMinutes: 60, timezone: 'UTC', ...over });

describe('session schedule validation', () => {
  it('accepts a plain interval and a floor-respecting cron', () => {
    expect(scheduleProblem(schedule())).toBeNull();
    expect(scheduleProblem(schedule({ cron: '0,30 9-17 * * 1-5', timezone: 'Europe/Berlin' }))).toBeNull();
  });

  it('names what is wrong', () => {
    expect(scheduleProblem(schedule({ timezone: 'Mars/Olympus' }))).toBe('invalid_timezone');
    expect(scheduleProblem(schedule({ cron: 'not a cron' }))).toBe('invalid_cron');
    expect(scheduleProblem(schedule({ cron: '*/5 * * * *' }))).toBe('cron_below_floor');
    expect(scheduleProblem(schedule({ fromHour: '25:00' }))).toBe('invalid_window');
  });

  it('the floor counts the wrap to the next hour', () => {
    expect(cronRespectsFloor('0,45 * * * *')).toBe(true);
    expect(cronRespectsFloor('0,50 * * * *')).toBe(false);
  });

  it('defaults a stored value rather than trusting it', () => {
    expect(readSessionSchedule(null)).toBeNull();
    expect(readSessionSchedule({ enabled: 'yes', everyMinutes: 7, timezone: 'Nope/Zone', cron: '* * * * *' }))
      .toEqual({ enabled: false, everyMinutes: 60, timezone: 'UTC' });
  });
});

describe('nextScheduledRun', () => {
  it('is null when the schedule is off', () => {
    expect(nextScheduledRun(schedule({ enabled: false }), new Date())).toBeNull();
    expect(nextScheduledRun(null, new Date())).toBeNull();
  });

  it('lowers an interval within a window to one cron', () => {
    expect(scheduleCron(schedule({ everyMinutes: 30, fromHour: '09:00', toHour: '12:00', weekdaysOnly: true }))).toBe('*/30 9,10,11 * * 1-5');
    expect(scheduleCron(schedule({ everyMinutes: 1440, fromHour: '07:00' }))).toBe('0 7 * * *');
  });

  it('keeps local wall-clock time across the US fall-back DST edge (2026-11-01)', () => {
    const daily = schedule({ everyMinutes: 1440, fromHour: '09:00', timezone: 'America/New_York' });
    // Before the change: 09:00 EDT is 13:00 UTC.
    expect(nextScheduledRun(daily, new Date('2026-10-31T12:00:00Z'))?.toISOString()).toBe('2026-10-31T13:00:00.000Z');
    // The run after that one falls on the first day of EST: 09:00 EST is 14:00 UTC.
    expect(nextScheduledRun(daily, new Date('2026-10-31T13:00:00Z'))?.toISOString()).toBe('2026-11-01T14:00:00.000Z');
  });

  it('fires strictly after the instant given', () => {
    const hourly = schedule();
    expect(nextScheduledRun(hourly, new Date('2026-12-10T09:00:00Z'))?.toISOString()).toBe('2026-12-10T10:00:00.000Z');
  });
});
