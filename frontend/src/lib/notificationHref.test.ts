import { describe, expect, it } from 'vitest';
import { notificationHref } from './notificationHref';

describe('notificationHref', () => {
  it('opens the conversation a chat alert names', () => {
    expect(notificationHref({ kind: 'chat_mention', ref: 'a b' })).toBe('/brainstorm?chat=a%20b');
    expect(notificationHref({ kind: 'chat_invite', ref: '7' })).toBe('/brainstorm?chat=7');
  });

  it('opens the path an alert carries', () => {
    expect(notificationHref({ kind: 'audit_complete', ref: '/projects/3?tab=health' })).toBe('/projects/3?tab=health');
  });

  it('leads nowhere for a notice with no path behind it', () => {
    expect(notificationHref({ kind: 'notice', ref: null })).toBeNull();
    expect(notificationHref({ kind: 'notice', ref: '42' })).toBeNull();
  });
});
