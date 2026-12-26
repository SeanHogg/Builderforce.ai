export interface TimeAgoOptions {
    /** The reader's locale; absent = the runtime's. */
    locale?: string;
    /** Under this many seconds the answer is "now" (0, the default: the minute form from the start). */
    justNowSeconds?: number;
}

/** "2 minutes ago" (or "in 2 minutes"), in minutes, hours, then days; `undefined` for a missing or unreadable time. */
export function timeAgo(iso: string | undefined, now: number, { locale, justNowSeconds = 0 }: TimeAgoOptions = {}): string | undefined {
    const at = iso ? Date.parse(iso) : NaN;
    if (Number.isNaN(at)) return undefined;
    const seconds = Math.round((at - now) / 1000);
    const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    const abs = Math.abs(seconds);
    if (abs < justNowSeconds) return format.format(0, 'second');
    if (abs < 3600) return format.format(Math.round(seconds / 60), 'minute');
    if (abs < 86400) return format.format(Math.round(seconds / 3600), 'hour');
    return format.format(Math.round(seconds / 86400), 'day');
}
