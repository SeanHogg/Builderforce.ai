/** Building and resolving {@link AnatomyText}: catalog keys under `objectAnatomy`, a person's own words, and a field's value in short. */
import { finite } from '../marketSize.js';
import type { AnatomyText, AnatomyTextValue } from './types.js';

export const ANATOMY_NAMESPACE = 'objectAnatomy';

/** The longest stretch of a person's own text a part quotes. */
const MAX_QUOTE = 160;

/** A message of the anatomy's own catalog section. */
export const message = (key: string, values?: Readonly<Record<string, AnatomyTextValue>>): AnatomyText =>
  ({ key: `${ANATOMY_NAMESPACE}.${key}`, ...(values ? { values } : {}) });

/** A message that already exists elsewhere in the catalog, by its full path. */
export const messageAt = (key: string, values?: Readonly<Record<string, AnatomyTextValue>>): AnatomyText =>
  ({ key, ...(values ? { values } : {}) });

export const literal = (value: string): AnatomyText => ({ literal: value });

/** Trimmed text, or an empty string for anything that is not text. */
export const textOf = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

export const quote = (value: string): AnatomyText =>
  literal(value.length > MAX_QUOTE ? `${value.slice(0, MAX_QUOTE - 1).trimEnd()}…` : value);

/** A person's own name for something, or a message when they gave none. */
export const nameOr = (value: unknown, fallback: AnatomyText): AnatomyText => {
  const own = textOf(value);
  return own ? quote(own) : fallback;
};

/** A count that is really there: a whole number, zero included. Undefined for anything else. */
export const countOf = (value: unknown): number | undefined => {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\s*\d[\d,]*\s*$/.test(value))) return undefined;
  const number = finite(value);
  return number !== undefined && number >= 0 ? Math.round(number) : undefined;
};

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** A stored value in short: the text itself, how many entries a list holds, or that something structured is set. */
export function valueText(value: unknown): AnatomyText {
  if (typeof value === 'string' && (ISO_DAY.test(value) || ISO_MOMENT.test(value)) && !Number.isNaN(Date.parse(value))) return { date: value };
  if (typeof value === 'string' && value.trim()) return quote(value.trim());
  // Twelve digits drop the noise of binary fractions (0.1 + 0.2) and nothing a person wrote.
  if (typeof value === 'number' && Number.isFinite(value)) return literal(String(Number(value.toPrecision(12))));
  if (typeof value === 'boolean') return message(value ? 'value.yes' : 'value.no');
  if (Array.isArray(value) && value.length) return message('value.items', { count: value.length });
  if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length) return message('value.set');
  return message('value.empty');
}

/** Looks a full catalog path up and fills it in. next-intl's root translator is one. */
export type AnatomyTranslate = (key: string, values?: Record<string, string | number>) => string;

/** The text a reader sees. The one place an anatomy becomes prose. */
export function resolveAnatomyText(text: AnatomyText, translate: AnatomyTranslate, locale: string): string {
  const resolve = (entry: AnatomyText): string => resolveAnatomyText(entry, translate, locale);
  if ('literal' in text) return text.literal;
  if ('date' in text) {
    // A day has no time zone; read in the reader's own it could fall on the day before.
    const format: Intl.DateTimeFormatOptions = ISO_DAY.test(text.date) ? { dateStyle: 'medium', timeZone: 'UTC' } : { dateStyle: 'medium', timeStyle: 'short' };
    return new Intl.DateTimeFormat(locale, format).format(new Date(text.date));
  }
  if ('list' in text) {
    const entries = text.list.map(resolve);
    if (text.join === 'items') return new Intl.ListFormat(locale, { type: 'unit', style: 'long' }).format(entries);
    // Chinese sentence punctuation carries its own spacing.
    return entries.join(locale.startsWith('zh') ? '' : ' ');
  }
  if (!text.values) return translate(text.key);
  return translate(text.key, Object.fromEntries(Object.entries(text.values)
    .map(([name, value]) => [name, typeof value === 'object' ? resolve(value) : value])));
}
