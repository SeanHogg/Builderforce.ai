export type FormatYmdOptions = {
  /** Read the UTC calendar date instead of the local one. */
  utc?: boolean;
  /** Placed between year, month and day (default none: `YYYYMMDD`). */
  separator?: string;
};

/** The one zero-padded calendar-date formatter (`YYYYMMDD`, or `YYYY-MM-DD` with a separator). */
export function formatYmd(date: Date, opts: FormatYmdOptions = {}): string {
  const utc = opts.utc === true;
  const y = utc ? date.getUTCFullYear() : date.getFullYear();
  const m = String((utc ? date.getUTCMonth() : date.getMonth()) + 1).padStart(2, "0");
  const d = String(utc ? date.getUTCDate() : date.getDate()).padStart(2, "0");
  const sep = opts.separator ?? "";
  return `${y}${sep}${m}${sep}${d}`;
}
