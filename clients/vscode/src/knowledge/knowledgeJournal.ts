/**
 * The knowledge host's diagnostic journal: a process-wide, bounded ring of structured entries (`analysis`, `l3-stop`,
 * `review-start`, `review-end`, `schedule`...) that the Knowledge view's Copy diagnostics prints (`loadTrace` answer), so a
 * person who cannot paste logs still hands a triager the decisions the host took. Each entry is also mirrored, as ONE line, to
 * the output channel through a sink set once at activation (`useJournalSink`: no `vscode` import here, so workers and tests load it).
 *
 * Pure data in, English lines out (read by triagers, not shown as UI): `ISO tag: k=v k=v`.
 */

export type JournalFields = Record<string, string | number | boolean>;

export interface JournalEntry {
  at: number;
  tag: string;
  fields: JournalFields;
}

/** Entries kept; the oldest is dropped past it. */
export const JOURNAL_CAP = 200;

const entries: JournalEntry[] = [];
let sink: ((line: string) => void) | undefined;

/** Where each entry's line is mirrored (the output channel); set once at activation. */
export function useJournalSink(next: ((line: string) => void) | undefined): void {
  sink = next;
}

const valueOf = (value: string | number | boolean): string => {
  const text = String(value);
  return /\s/.test(text) ? JSON.stringify(text) : text;
};

/** `ISO tag: k=v k=v` (values with whitespace are quoted). */
export function formatJournalEntry(entry: JournalEntry): string {
  const fields = Object.entries(entry.fields).map(([k, v]) => `${k}=${valueOf(v)}`).join(" ");
  return `${new Date(entry.at).toISOString()} ${entry.tag}:${fields ? ` ${fields}` : ""}`;
}

/** Records one entry (and mirrors its line to the sink). */
export function journal(tag: string, fields: JournalFields, at: number = Date.now()): void {
  const entry: JournalEntry = { at, tag, fields };
  entries.push(entry);
  if (entries.length > JOURNAL_CAP) entries.splice(0, entries.length - JOURNAL_CAP);
  sink?.(`[journal] ${formatJournalEntry(entry)}`);
}

/** The newest `n` entries as lines, oldest first. */
export function journalTail(n: number): string[] {
  // `slice(-0)` is `slice(0)` (everything), so a zero or negative count must short-circuit.
  if (!(n > 0)) return [];
  return entries.slice(-n).map(formatJournalEntry);
}

/** Empties the ring (tests). */
export function clearJournal(): void {
  entries.length = 0;
}
