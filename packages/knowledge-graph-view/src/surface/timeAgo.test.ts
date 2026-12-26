import { describe, expect, it } from 'vitest';
import { timeAgo } from './timeAgo';

const now = Date.parse('2026-01-10T12:00:00Z');
const en = { locale: 'en' };

describe('timeAgo', () => {
    it('words minutes, hours, then days', () => {
        expect(timeAgo('2026-01-10T11:55:00Z', now, en)).toBe('5 minutes ago');
        expect(timeAgo('2026-01-10T09:00:00Z', now, en)).toBe('3 hours ago');
        expect(timeAgo('2026-01-08T12:00:00Z', now, en)).toBe('2 days ago');
        expect(timeAgo('2026-01-10T12:02:00Z', now, en)).toBe('in 2 minutes');
    });

    it('regression: a moment ago is "now" only for a caller that asks for it', () => {
        const justNow = { ...en, justNowSeconds: 45 };
        expect(timeAgo('2026-01-10T11:59:40Z', now, justNow)).toBe('now');
        expect(timeAgo('2026-01-10T11:59:15Z', now, justNow)).toBe('1 minute ago');
        expect(timeAgo('2026-01-10T11:59:40Z', now, en)).toBe('this minute');
    });

    it('has no words for a missing or unreadable time', () => {
        for (const iso of [undefined, '', 'not a time']) expect(timeAgo(iso, now)).toBeUndefined();
    });
});
