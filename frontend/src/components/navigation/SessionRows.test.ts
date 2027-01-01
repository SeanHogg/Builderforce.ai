import { describe, expect, it } from 'vitest';
import { shownSessions } from './SessionRows';

const sessions = Array.from({ length: 12 }, (_, index) => ({ id: `s${index}` }));
const ids = (currentId: string | null) => shownSessions(sessions, currentId).map((session) => session.id);

describe('the sessions listed under Idea', () => {
  it('are the newest few; the rest are in All sessions', () => {
    expect(ids(null)).toEqual(['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7']);
  });

  it('always hold the open one, first, however old it is', () => {
    expect(ids('s11')).toEqual(['s11', 's0', 's1', 's2', 's3', 's4', 's5', 's6']);
    expect(ids('s2')).toHaveLength(8);
    expect(ids('elsewhere')[0]).toBe('s0');
  });
});
