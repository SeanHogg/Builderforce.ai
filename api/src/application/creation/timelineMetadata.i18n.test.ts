import { describe, expect, it } from 'vitest';
import { readTimelineMessage, sanitizeTimelineI18n, sanitizeTimelineMetadata } from './timelineMetadata';

describe('readTimelineMessage', () => {
  it('reads the bounded id, role and body, or null without an id or body', () => {
    expect(readTimelineMessage({ clientMessageId: ' a ', role: 'assistant', body: ' hi ' })).toEqual({ clientMessageId: 'a', role: 'assistant', body: 'hi' });
    expect(readTimelineMessage({ clientMessageId: 'a', body: 'x' })?.role).toBe('user');
    expect(readTimelineMessage({ clientMessageId: '', body: 'x' })).toBeNull();
    expect(readTimelineMessage({ clientMessageId: 'a', body: '  ' })).toBeNull();
    expect(readTimelineMessage({ clientMessageId: 'x'.repeat(300), body: 'y' })?.clientMessageId).toHaveLength(128);
  });
});

describe('sanitizeTimelineI18n', () => {
  it('keeps a catalog key and its scalar params on an assistant or system row', () => {
    expect(sanitizeTimelineI18n({ key: 'creationCanvas.workforceChat.assigned', params: { task: 'Draft', n: 2, bad: { x: 1 } } }, 'assistant'))
      .toEqual({ i18n: { key: 'creationCanvas.workforceChat.assigned', params: { task: 'Draft', n: 2 } } });
    expect(sanitizeTimelineI18n({ key: 'a.b' }, 'system')).toEqual({ i18n: { key: 'a.b' } });
  });

  it('refuses a person\'s row, a malformed key and a non-object', () => {
    expect(sanitizeTimelineI18n({ key: 'a.b' }, 'user')).toEqual({});
    expect(sanitizeTimelineI18n({ key: 'not a key!' }, 'assistant')).toEqual({});
    expect(sanitizeTimelineI18n('a.b', 'assistant')).toEqual({});
  });

  it('regression: sanitizeTimelineMetadata carries i18n for an agent-authored row and drops it from a person\'s', () => {
    const meta = { i18n: { key: 'creationCanvas.workforceChat.failed', params: { reason: 'x' } }, authoredBy: { kind: 'agent', ref: 'manifest:w', name: 'w' } };
    expect(sanitizeTimelineMetadata(meta, 'assistant', { userId: 'u', name: 'U' })).toMatchObject({ i18n: { key: 'creationCanvas.workforceChat.failed' }, authoredBy: { ref: 'manifest:w' } });
    expect(sanitizeTimelineMetadata(meta, 'user', { userId: 'u', name: 'U' })).not.toHaveProperty('i18n');
  });
});
