import { describe, expect, it } from 'vitest';
import { dateToLocalInput, isoToLocalInput, localInputToIso, nextHourLocalInput } from './datetimeLocalInput';

// Dates are built from LOCAL fields, so the expected literals hold in any runtime
// zone (including non-UTC ones) without relying on process.env.TZ.

describe('dateToLocalInput', () => {
  it('prints the local fields, zero-padded', () => {
    expect(dateToLocalInput(new Date(2026, 2, 5, 9, 7))).toBe('2026-03-05T09:07');
    expect(dateToLocalInput(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31T23:59');
    expect(dateToLocalInput(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01T00:00');
  });
});

describe('isoToLocalInput', () => {
  it('renders the instant in the reader\'s zone', () => {
    expect(isoToLocalInput(new Date(2026, 2, 5, 9, 7).toISOString())).toBe('2026-03-05T09:07');
    expect(isoToLocalInput(new Date(2026, 6, 15, 17, 30).toISOString())).toBe('2026-07-15T17:30');
  });

  it('returns empty for absent or invalid input', () => {
    expect(isoToLocalInput(null)).toBe('');
    expect(isoToLocalInput(undefined)).toBe('');
    expect(isoToLocalInput('')).toBe('');
    expect(isoToLocalInput('not a date')).toBe('');
  });
});

describe('localInputToIso', () => {
  it('reads the value as local time', () => {
    expect(localInputToIso('2026-03-05T09:07')).toBe(new Date(2026, 2, 5, 9, 7).toISOString());
  });

  it('round-trips with isoToLocalInput', () => {
    expect(isoToLocalInput(localInputToIso('2026-03-05T09:07'))).toBe('2026-03-05T09:07');
  });

  it('returns null for empty or invalid input', () => {
    expect(localInputToIso('')).toBeNull();
    expect(localInputToIso('nope')).toBeNull();
  });
});

describe('nextHourLocalInput', () => {
  it('is the top of the next local hour', () => {
    expect(nextHourLocalInput(new Date(2026, 2, 5, 9, 41, 12))).toBe('2026-03-05T10:00');
  });

  it('rolls over the day and year', () => {
    expect(nextHourLocalInput(new Date(2026, 11, 31, 23, 30))).toBe('2027-01-01T00:00');
  });
});

describe('regression: Calendar, BroadcastComposer, ScheduleMeetingPanel, CalendarEventDetail, BookAdvisorPanel and ContinueAdvisor share one formula', () => {
  it('matches the legacy offset-corrected formulation in the runtime zone', () => {
    const date = new Date(2026, 11, 31, 23, 59);
    const legacy = new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    expect(dateToLocalInput(date)).toBe(legacy);
    expect(legacy).toBe('2026-12-31T23:59');
  });
});
