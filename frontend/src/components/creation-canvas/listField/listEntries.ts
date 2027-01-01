/** What a list field holds and the changes a person makes to it. Pure: the editor draws, the field's one writer stores. */

/** A line of text, or a titled entry (`SpecFieldRender` `list`) whose other fields are kept as they are. */
export type ListEntry = string | ({ title: string; detail?: string } & Record<string, unknown>);

const isEntry = (value: unknown): value is ListEntry => typeof value === 'string'
  || (typeof value === 'object' && value !== null && typeof (value as { title?: unknown }).title === 'string'
    && ['string', 'undefined'].includes(typeof (value as { detail?: unknown }).detail));

/** The entries of a list field: none written yet is an empty list; null for a value that is not a list this editor can keep whole. */
export function listEntriesOf(value: unknown): readonly ListEntry[] | null {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) && value.every(isEntry) ? value : null;
}

export const entryText = (entry: ListEntry): string => (typeof entry === 'string' ? entry : entry.title);

export function withEntryText(entry: ListEntry, text: string): ListEntry {
  return typeof entry === 'string' ? text : { ...entry, title: text };
}

/** A new entry in the shape the list already has. */
export function addedEntry(entries: readonly ListEntry[], text: string): ListEntry[] {
  return [...entries, entries.length > 0 && typeof entries[0] !== 'string' ? { title: text } : text];
}

export const sameEntries = (one: unknown, other: unknown): boolean => JSON.stringify(one) === JSON.stringify(other);

const trimmed = (entry: ListEntry): ListEntry => (typeof entry === 'string' ? entry.trim()
  : { ...entry, title: entry.title.trim(), ...(entry.detail !== undefined && { detail: entry.detail.trim() }) });

/** Something is written in it; a titled entry also counts by its other fields (a link keeps its address when its name is cleared). */
const holdsSomething = (entry: ListEntry): boolean => (typeof entry === 'string' ? entry !== ''
  : Object.values(entry).some((value) => value !== undefined && value !== null && value !== ''));

/** The list once a person has finished with it: without spaces round its texts and without empty entries. The same list when nothing changes. */
export function tidiedEntries(entries: readonly ListEntry[]): readonly ListEntry[] {
  const next = entries.map(trimmed).filter(holdsSomething);
  return sameEntries(next, entries) ? entries : next;
}

export function movedEntry(entries: readonly ListEntry[], from: number, by: -1 | 1): readonly ListEntry[] {
  const to = from + by;
  if (to < 0 || to >= entries.length) return entries;
  const next = [...entries];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
