import { describe, expect, it } from 'vitest';
import { calendarEventDays, calendarEventEnd, calendarEventStart, type CalendarEvent } from './calendar.js';

const event = (fields: Partial<CalendarEvent>): CalendarEvent => ({ id: 'e', subject: 'Event', startISO: '2026-12-01', ...fields });
const localMidnight = (year: number, monthIndex: number, day: number) => new Date(year, monthIndex, day).getTime();

describe('calendar event extent', () => {
  it('reads an all-day YYYY-MM-DD start as the reader\'s local midnight, not UTC midnight', () => {
    expect(calendarEventStart(event({ allDay: true }))).toBe(localMidnight(2026, 11, 1));
  });

  it('covers the whole day of an all-day event with no end', () => {
    const holiday = event({ allDay: true, startISO: '2026-12-25' });
    expect(calendarEventEnd(holiday)).toBe(localMidnight(2026, 11, 26));
    expect(calendarEventDays(holiday)).toBe(1);
  });

  it('treats an all-day date-only end as inclusive of that day', () => {
    const offsite = event({ allDay: true, startISO: '2026-12-01', endISO: '2026-12-03' });
    expect(calendarEventEnd(offsite)).toBe(localMidnight(2026, 11, 4));
    expect(calendarEventDays(offsite)).toBe(3);
  });

  it('keeps an all-day date-only end equal to its start to one day', () => {
    const single = event({ allDay: true, startISO: '2026-12-01', endISO: '2026-12-01' });
    expect(calendarEventEnd(single)).toBe(localMidnight(2026, 11, 2));
    expect(calendarEventDays(single)).toBe(1);
  });

  it('rolls an all-day event across a month end', () => {
    const span = event({ allDay: true, startISO: '2026-11-30', endISO: '2026-12-01' });
    expect(calendarEventEnd(span)).toBe(localMidnight(2026, 11, 2));
    expect(calendarEventDays(span)).toBe(2);
  });

  it('uses a timed event\'s own end, and never ends before it starts', () => {
    const start = '2026-12-01T09:00:00Z';
    expect(calendarEventEnd(event({ startISO: start, endISO: '2026-12-01T10:30:00Z' }))).toBe(Date.parse('2026-12-01T10:30:00Z'));
    expect(calendarEventEnd(event({ startISO: start, endISO: '2026-12-01T08:00:00Z' }))).toBe(Date.parse(start));
    expect(calendarEventEnd(event({ startISO: start }))).toBe(Date.parse(start));
  });
});
