import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import {
  createNewsletterTemplate,
  listNewsletterEvents,
  listNewsletterSubscribers,
  listNewsletterTemplates,
  patchNewsletterTemplate,
  recordNewsletterEvent,
  withIsoTimestamps,
} from './adminNewsletter';

const T = new Date('2026-12-01T10:00:00.000Z');
const ISO = '2026-12-01T10:00:00.000Z';

describe('withIsoTimestamps', () => {
  it('stringifies set timestamps and nulls unset ones', () => {
    expect(withIsoTimestamps({ createdAt: T, updatedAt: null })).toEqual({ createdAt: ISO, updatedAt: null });
  });
});

describe('listNewsletterSubscribers', () => {
  it('returns every timestamp column as an ISO string or null', async () => {
    const db = fakeDb([[{
      id: 1, email: 'a@b.c', createdAt: T, updatedAt: T,
      subscribedAt: T, unsubscribedAt: null, lastCommunicationAt: T,
    }]]);
    const rows = await listNewsletterSubscribers(db as never, { status: 'subscribed', q: 'a@', limit: 10 });
    expect(rows).toEqual([{
      id: 1, email: 'a@b.c', createdAt: ISO, updatedAt: ISO,
      subscribedAt: ISO, unsubscribedAt: null, lastCommunicationAt: ISO,
    }]);
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]?.where).toBeDefined();
  });

  it('applies no filter when none is given', async () => {
    const db = fakeDb([[]]);
    await listNewsletterSubscribers(db as never, { limit: 5 });
    expect(db.calls[0]?.where).toBeUndefined();
  });
});

describe('listNewsletterTemplates / listNewsletterEvents', () => {
  it('maps template timestamps to ISO', async () => {
    const db = fakeDb([[{ id: 1, name: 'n', createdAt: T, updatedAt: null }]]);
    expect(await listNewsletterTemplates(db as never)).toEqual([{ id: 1, name: 'n', createdAt: ISO, updatedAt: null }]);
  });

  it('maps event timestamps to ISO', async () => {
    const db = fakeDb([[{ id: 3, eventType: 'email_opened', createdAt: T }, { id: 4, eventType: 'email_opened', createdAt: null }]]);
    const events = await listNewsletterEvents(db as never, 10);
    expect(events.map((e) => e.createdAt)).toEqual([ISO, null]);
  });
});

describe('createNewsletterTemplate', () => {
  const input = { name: 'N', slug: 's', subject: 'S', preheader: null, bodyMarkdown: 'B', isActive: true };

  it('returns null without inserting when the slug is taken', async () => {
    const db = fakeDb([[{ id: 9 }]]);
    expect(await createNewsletterTemplate(db as never, input, 'u1')).toBeNull();
    expect(db.calls.map((c) => c.kind)).toEqual(['select']);
  });

  it('inserts with the actor as creator and updater and returns the ISO row', async () => {
    const db = fakeDb([[], [{ id: 2, ...input, createdAt: T, updatedAt: T }]]);
    const created = await createNewsletterTemplate(db as never, input, 'u1');
    expect(created).toMatchObject({ id: 2, createdAt: ISO });
    expect(db.calls[1]?.payload).toMatchObject({ ...input, createdBy: 'u1', updatedBy: 'u1' });
  });

  it('throws when the insert returns no row', async () => {
    const db = fakeDb([[], []]);
    await expect(createNewsletterTemplate(db as never, input, 'u1')).rejects.toThrow('Failed to create template');
  });
});

describe('patchNewsletterTemplate', () => {
  it('trims strings, honours a null preheader and ignores wrong types', async () => {
    const db = fakeDb([[{ id: 5, createdAt: T, updatedAt: T }]]);
    const out = await patchNewsletterTemplate(db as never, 5, {
      name: '  Hi ', slug: 5, preheader: null, bodyMarkdown: ' b ', isActive: 'yes',
    }, 'u2');
    expect(out).toMatchObject({ id: 5, createdAt: ISO });
    const payload = db.calls[0]?.payload as Record<string, unknown>;
    expect(payload).toMatchObject({ name: 'Hi', preheader: null, bodyMarkdown: 'b', updatedBy: 'u2' });
    expect(payload).not.toHaveProperty('slug');
    expect(payload).not.toHaveProperty('isActive');
  });

  it('regression: a fractional id reaches the lookup and a missing template is null (the route answers 404)', async () => {
    const db = fakeDb([[]]);
    expect(await patchNewsletterTemplate(db as never, 1.5, {}, 'u2')).toBeNull();
  });
});

describe('recordNewsletterEvent', () => {
  it('is false and writes nothing for an unknown subscriber', async () => {
    const db = fakeDb([[]]);
    expect(await recordNewsletterEvent(db as never, { email: 'x@y.z', eventType: 'email_opened' })).toBe(false);
    expect(db.calls).toHaveLength(1);
  });

  it('records the event without touching the subscriber for a non-send event', async () => {
    const db = fakeDb([[{ id: 8 }], []]);
    expect(await recordNewsletterEvent(db as never, { email: 'x@y.z', eventType: 'email_opened', templateId: 3 })).toBe(true);
    expect(db.calls.map((c) => c.kind)).toEqual(['select', 'insert']);
    expect(db.calls[1]?.payload).toMatchObject({ subscriberId: 8, templateId: 3, eventType: 'email_opened', metadata: null });
  });

  it('stamps the subscriber last-communication when a template was sent', async () => {
    const db = fakeDb([[{ id: 8 }], [], []]);
    await recordNewsletterEvent(db as never, { email: 'x@y.z', eventType: 'template_sent' });
    expect(db.calls.map((c) => c.kind)).toEqual(['select', 'insert', 'update']);
    expect(db.calls[1]?.payload).toMatchObject({ templateId: null });
  });
});
