/*
 * No `'use client'`: drawn only inside the `CreationCanvas` client boundary (and the editor webview's).
 */
import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { addedEntry, entryText, listEntriesOf, movedEntry, sameEntries, tidiedEntries, withEntryText, type ListEntry } from './listEntries';
import styles from './ListFieldEditor.module.css';

const MOVE_KEYS: Readonly<Record<string, -1 | 1>> = { ArrowUp: -1, ArrowDown: 1 };

/** Where the focus goes once the list `wrote` is drawn: a control of a row, or the field that adds (no such row). */
interface FocusAfter { row: number; control: string; wrote: readonly ListEntry[] }

/**
 * THE editor of a list field: change a line, take it out, put it earlier or later, add one. Every step is a button, so it works by
 * touch and by keyboard, and Alt with an arrow moves the line being typed in. Draws nothing for a value it could not keep whole.
 * Give it a key per object and field: the line half typed and what was announced belong to one list.
 */
export function ListFieldEditor({ label, value, emptyKey = 'empty', disabled, onChange }: {
  label: string; value: unknown; disabled: boolean; onChange: (next: readonly ListEntry[]) => void;
  /** What an empty list says (`SettingsField.emptyKey`). */
  emptyKey?: string;
}) {
  const t = useTranslations('creationCanvas.listEditor');
  const root = useRef<HTMLDivElement>(null);
  const focusAfter = useRef<FocusAfter | null>(null);
  const typed = useRef(false);
  const [draft, setDraft] = useState('');
  const [said, setSaid] = useState('');
  /** The last entry was taken out: a field with entries of its own to fall back on draws those next. */
  const [emptied, setEmptied] = useState(false);
  const entries = listEntriesOf(value);

  useEffect(() => {
    const after = focusAfter.current;
    if (!after) return;
    focusAfter.current = null;
    // The write was refused and this is a later change, by somebody else: their edit does not take this person's focus.
    if (!sameEntries(value, after.wrote)) return;
    const row = root.current?.querySelector(`[data-row="${after.row}"]`);
    (row?.querySelector<HTMLElement>(after.control) ?? root.current?.querySelector<HTMLElement>('[data-add]'))?.focus();
  }, [value]);

  /** Once after typing, and a write only when there is something to tidy. */
  const tidy = () => {
    if (!typed.current) return;
    typed.current = false;
    if (!entries || disabled) return;
    const next = tidiedEntries(entries);
    if (next !== entries) onChange(next);
  };
  // Closed with Escape, or for another object, while a line has the focus: no blur comes. Keyed, so the last `tidy` writes to this
  // list's own object; a layout effect, so the write is there before a host that is closing too saves what still waits.
  const lastTidy = useRef(tidy);
  useLayoutEffect(() => { lastTidy.current = tidy; });
  useLayoutEffect(() => () => lastTidy.current(), []);

  if (!entries) return null;

  const move = (from: number, by: -1 | 1, control: string) => {
    const next = movedEntry(entries, from, by);
    if (next === entries) return;
    focusAfter.current = { row: from + by, control, wrote: next };
    setSaid(t('moved', { title: entryText(entries[from]!), position: from + by + 1, count: entries.length }));
    setEmptied(false);
    onChange(next);
  };
  const remove = (at: number) => {
    const next = entries.filter((_, index) => index !== at);
    focusAfter.current = { row: Math.min(at, next.length - 1), control: 'input', wrote: next };
    setSaid(t('removed', { title: entryText(entries[at]!) }));
    setEmptied(next.length === 0);
    onChange(next);
  };
  const replace = (at: number, entry: ListEntry) => {
    typed.current = true;
    onChange(entries.map((one, index) => (index === at ? entry : one)));
  };
  /** Leaving the whole list tidies it, not leaving a line: a line taken out while the person goes to the next would move that one away. */
  const leave = (event: FocusEvent) => {
    if (!root.current?.contains(event.relatedTarget)) tidy();
  };
  const add = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    setSaid(t('added', { title: text }));
    setEmptied(false);
    onChange(addedEntry(entries, text));
  };
  const onRowKey = (event: KeyboardEvent, at: number) => {
    const by = event.altKey ? MOVE_KEYS[event.key] : undefined;
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    move(at, by, 'input');
  };

  return <div
    ref={root} className={styles.list} role="group" aria-label={label} onBlur={leave}
    // A pressed button does not take the focus: where a browser gives a button none, the press would otherwise count as leaving.
    onMouseDown={(event) => { if ((event.target as Element).closest('button')) event.preventDefault(); }}
  >
    <span className={styles.name} aria-hidden>{label}</span>
    {entries.length === 0 && <p className={styles.empty}>{t(emptyKey as 'empty')}</p>}
    {entries.length > 0 && <ol>{entries.map((entry, at) => {
      const place = { label, position: at + 1 };
      return <li key={at} data-row={at}>
        <span className={styles.words}>
          <input
            value={entryText(entry)} disabled={disabled} aria-label={t('entry', place)} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            onKeyDown={(event) => onRowKey(event, at)} onChange={(event) => replace(at, withEntryText(entry, event.target.value))}
          />
          {typeof entry !== 'string' && <input
            value={entry.detail ?? ''} disabled={disabled} aria-label={t('detail', place)} placeholder={t('detailPlaceholder')}
            onChange={(event) => replace(at, { ...entry, detail: event.target.value })}
          />}
        </span>
        {!disabled && <IconBar className={styles.acts} mode="actions" label={t('actions', place)} value={null} items={[
          { id: 'up', label: t('up'), icon: 'arrow-up', disabled: at === 0, run: () => move(at, -1, '[data-iconbar-item="up"]') },
          { id: 'down', label: t('down'), icon: 'arrow-down', disabled: at === entries.length - 1, run: () => move(at, 1, '[data-iconbar-item="down"]') },
          { id: 'remove', label: t('remove'), icon: 'trash', tone: 'danger', run: () => remove(at) },
        ]} />}
      </li>;
    })}</ol>}
    {!disabled && <div className={styles.add}>
      <input
        data-add="" value={draft} aria-label={t('newEntry', { label })} placeholder={t('newPlaceholder')} onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); add(); } }}
      />
      <IconBar mode="actions" label={t('newEntry', { label })} value={null} items={[{ id: 'add', label: t('add'), icon: 'plus', disabled: !draft.trim(), run: add }]} />
    </div>}
    <span className={styles.said} role="status">{emptied && entries.length > 0 ? t('restored') : said}</span>
  </div>;
}
