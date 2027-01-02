// No 'use client': rendered only inside its callers' own client boundaries
// (`CanvasObjectPicker.tsx`, itself inside `CreationCanvas`'s).
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Icon } from './Icon';

/**
 * ONE searchable, anchored, categorized picker: pick one thing from a catalog grouped into families, searchable across the whole
 * catalog regardless of which family is open. The search/filter/keyboard-close/outside-click behaviour and the placement live here.
 *
 * Presentation is NOT shared: callers supply `classNames` for the handful of slots this renders and keep their own CSS module.
 */

export interface SearchPickerItem<K extends string> {
  kind: K;
  label: string;
  description: string;
  /**
   * Shown, named, and refused.
   *
   * A catalog entry this caller may not choose is DISABLED rather than dropped, which is
   * the rule the rest of the product follows (`<RoleGate>` disables and never hides).
   * Hiding it means nobody can discover the capability, and a person who cannot see the
   * row cannot understand why the documentation mentions it — an absence is a smaller
   * product, where a refusal is a boundary. `lockedReason` becomes the tooltip, so the
   * row says WHY rather than merely being grey.
   */
  locked?: boolean;
  lockedReason?: string;
}

export interface SearchPickerSection<K extends string> {
  /** Stable identity for the category's chip and the "found in Y" tag on a search hit. */
  key: string;
  label: string;
  items: SearchPickerItem<K>[];
}

export interface SearchPickerClassNames {
  root: string;
  head: string;
  close: string;
  search: string;
  groups: string;
  list: string;
  empty: string;
  hint: string;
}

export interface SearchPickerProps<K extends string> {
  /** Where it opens, in screen px. With no room under it, it stands on `y` instead of hanging from it. */
  anchor: { x: number; y: number };
  sections: SearchPickerSection<K>[];
  /** A shortlist of what `sections` already holds: the first chip, and the one it opens on. Its items are listed once, in it or in their own. */
  featured?: { label: string; kinds: readonly K[] };
  /** Section it opens on. Undefined = the shortlist, or with none every section. */
  initialGroupKey?: string;
  classNames: SearchPickerClassNames;
  /** What the panel is headed. */
  heading: string;
  /** What happens after a choice, under the list. */
  hint?: string;
  ariaLabel: string;
  /** The search field's name, and what stands in it while it is empty. */
  searchLabel: string;
  searchPlaceholder: string;
  categoriesLabel: string;
  allGroupsLabel: string;
  closeLabel: string;
  noMatches: (query: string) => string;
  /** Item `data-testid`s render as `${testIdPrefix}-${kind}`. */
  testIdPrefix: string;
  dialogTestId?: string;
  onPick: (kind: K) => void;
  /**
   * Carry a row out of the picker and put it down somewhere.
   *
   * Optional, because "choose one and it lands in the middle" is a complete
   * interaction and some catalogs have nowhere to be dropped. Where a surface DOES
   * have a place — a board where where-you-drop-it is the point — a picker whose
   * rows can only be clicked forces every placement to be followed by a drag, which
   * is the interaction this exists to remove. The picker stays open during the drag
   * so several steps can be laid out in a row.
   */
  onDragStart?: (kind: K, event: React.DragEvent<HTMLButtonElement>) => void;
  onClose: () => void;
}

/** The chip of the shortlist; no section has this key. */
const FEATURED = 'featured';
/** Less than this under the anchor is no room for the panel, when there is more above. */
const ROOM = 320;
const GAP = 8;

/** Under `y`, or standing on it. `--picker-room` is how tall it may get there. */
export function pickerPlace({ x, y }: { x: number; y: number }, viewport: number): CSSProperties {
  const below = viewport - y;
  return below < ROOM && y > below
    ? { left: `${x}px`, bottom: `${below + GAP}px`, '--picker-room': `${y - 2 * GAP}px` } as CSSProperties
    : { left: `${x}px`, top: `${y}px`, '--picker-room': `${below - GAP}px` } as CSSProperties;
}

export function SearchPicker<K extends string>({
  anchor,
  sections,
  featured,
  initialGroupKey,
  classNames,
  heading,
  hint,
  ariaLabel,
  searchLabel,
  searchPlaceholder,
  categoriesLabel,
  allGroupsLabel,
  closeLabel,
  noMatches,
  testIdPrefix,
  dialogTestId,
  onPick,
  onDragStart,
  onClose,
}: SearchPickerProps<K>) {
  const [query, setQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState<string | null>(initialGroupKey ?? (featured ? FEATURED : null));
  const ref = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => { searchRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } };
    const onDown = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Node && !ref.current?.contains(target)) onClose();
    };
    window.addEventListener('keydown', onKey);
    // A frame later — the click that opened this is still propagating.
    const timer = window.setTimeout(() => window.addEventListener('mousedown', onDown), 0);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(timer);
      window.removeEventListener('mousedown', onDown);
    };
  }, [onClose]);

  const searching = query.trim().length > 0;
  const shortlist = useMemo<SearchPickerSection<K> | null>(() => {
    if (!featured) return null;
    const all = new Map(sections.flatMap((section) => section.items.map((item) => [item.kind, item] as const)));
    return { key: FEATURED, label: featured.label, items: featured.kinds.flatMap((kind) => all.get(kind) ?? []) };
  }, [featured, sections]);
  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    // Searching ignores the open section on purpose: narrowing to "everything
    // matching X" beats answering "no results" while holding the thing asked for.
    const source = searching || activeGroup === null
      ? sections
      : activeGroup === FEATURED ? shortlist ? [shortlist] : [] : sections.filter((section) => section.key === activeGroup);
    return source.flatMap((section) => section.items
      .filter((item) => !needle || `${item.kind} ${item.label} ${section.label}`.toLowerCase().includes(needle))
      .map((item) => ({ ...item, sectionKey: section.key, sectionLabel: section.label })));
  }, [activeGroup, query, searching, sections, shortlist]);
  const choose = (group: string | null) => { setQuery(''); setActiveGroup(group); };
  const chip = (group: string | null, label: string) => <button
    key={group ?? 'all'}
    type="button"
    data-testid={`${testIdPrefix}-group-${group ?? 'all'}`}
    aria-pressed={!searching && activeGroup === group}
    onClick={() => choose(group)}
  >{label}</button>;

  return (
    <div
      ref={ref}
      className={classNames.root}
      data-testid={dialogTestId}
      role="dialog"
      aria-label={ariaLabel}
      style={pickerPlace(anchor, typeof window === 'undefined' ? 0 : window.innerHeight)}
    >
      <div className={classNames.head}>
        <strong>{heading}</strong>
        <button type="button" className={classNames.close} aria-label={closeLabel} title={closeLabel} onClick={onClose}>
          <Icon name="close" size={15} />
        </button>
      </div>
      <input
        ref={searchRef}
        className={classNames.search}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={searchPlaceholder}
        aria-label={searchLabel}
      />
      <div className={classNames.groups} role="group" aria-label={categoriesLabel}>
        {shortlist && chip(FEATURED, shortlist.label)}
        {chip(null, allGroupsLabel)}
        {sections.map((section) => chip(section.key, section.label))}
      </div>
      <div className={classNames.list}>
        {items.length === 0 && <p className={classNames.empty}>{noMatches(query.trim())}</p>}
        {items.map((item) => (
          <button
            key={`${item.sectionKey}-${item.kind}`}
            type="button"
            data-testid={`${testIdPrefix}-${item.kind}`}
            data-locked={item.locked ? 'true' : undefined}
            disabled={item.locked}
            // The tooltip, and for a screen reader the button's description.
            title={item.locked && item.lockedReason ? item.lockedReason : searching ? `${item.description} · ${item.sectionLabel}` : item.description}
            draggable={!!onDragStart && !item.locked}
            {...(onDragStart && !item.locked ? { onDragStart: (event: React.DragEvent<HTMLButtonElement>) => onDragStart(item.kind, event) } : {})}
            onClick={() => onPick(item.kind)}
          ><span aria-hidden="true">＋</span>{item.label}</button>
        ))}
      </div>
      {hint && <p className={classNames.hint}>{hint}</p>}
    </div>
  );
}
