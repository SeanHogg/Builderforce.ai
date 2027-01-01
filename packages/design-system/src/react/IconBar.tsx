'use client';

import { Fragment, useEffect, useRef, useState, type ElementType, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { iconName } from '../icons';
import { Icon } from './Icon';

/**
 * THE row of icon controls. Three uses, one look:
 *
 *  - `tabs`    which view you are in. The selected item shows icon + text, the rest the icon only.
 *              All items with an `href` → a `<nav>` of links; otherwise a tablist of buttons.
 *  - `toggle`  independent or exclusive on/off choices (`aria-pressed`).
 *  - `actions` icon only; the text appears on hover, on focus and while the item's panel is open.
 *
 * The label is ALWAYS in the DOM (hidden visually, never removed), so every item has an accessible name.
 * Looks live in `iconBar.css`, drawn from the `--bf-*` tokens.
 */
export type IconBarMode = 'tabs' | 'toggle' | 'actions';

export interface IconBarItem {
  id: string;
  label: string;
  /** Registry name or legacy glyph. Without one the label is always visible. */
  icon?: string | undefined;
  /** Makes the item a link, drawn with `linkAs`. */
  href?: string | undefined;
  badge?: ReactNode;
  /** Stays visible and focusable, but does nothing. `title` says why. */
  disabled?: boolean | undefined;
  /** Tooltip; the label when omitted. */
  title?: string | undefined;
  /** Caption drawn before the first item of each group. */
  group?: string | undefined;
}

export interface IconBarProps {
  /** Accessible name of the row. */
  label: string;
  items: readonly IconBarItem[];
  /** Selected tab / pressed toggle / open action. `null` when none is. */
  value: string | null;
  onPick?: ((id: string) => void) | undefined;
  mode?: IconBarMode | undefined;
  /** The host's link component (`next/link`); this package imports no router. */
  linkAs?: ElementType | undefined;
  className?: string | undefined;
}

const ROW_ROLE = { tabs: 'tablist', toggle: 'group', actions: 'toolbar' } as const;
const ITEM = '[data-iconbar-item]';

/** Where an arrow / Home / End key leads from `index`, or `null` for a key the row does not use. */
export function nextIconBarIndex(key: string, index: number, count: number): number | null {
  if (count === 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowRight') return (index + 1) % count;
  if (key === 'ArrowLeft') return (index - 1 + count) % count;
  return null;
}

/** The glyphs more than one item draws: such an item keeps its label, because its icon cannot tell it apart. */
function sharedGlyphs(items: readonly IconBarItem[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const { icon } of items) {
    if (!icon) continue;
    const glyph = iconName(icon);
    if (seen.has(glyph)) shared.add(glyph);
    seen.add(glyph);
  }
  return shared;
}

/** The ARIA state an item carries, by mode. */
function stateProps(mode: IconBarMode, asLinks: boolean, selected: boolean): Record<string, string | boolean | undefined> {
  if (asLinks) return { 'aria-current': selected ? 'page' : undefined };
  if (mode === 'tabs') return { role: 'tab', 'aria-selected': selected };
  if (mode === 'toggle') return { 'aria-pressed': selected };
  return { 'aria-expanded': selected ? true : undefined };
}

export function IconBar({ label, items, value, onPick, mode = 'tabs', linkAs: LinkTag = 'a', className }: IconBarProps) {
  const rowRef = useRef<HTMLElement | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const asLinks = mode === 'tabs' && items.length > 0 && items.every((item) => item.href != null);
  const roving = mode !== 'toggle';
  const ambiguous = sharedGlyphs(items);
  const has = (id: string | null) => id !== null && items.some((item) => item.id === id);
  const tabStop = has(focusedId) ? focusedId : has(value) ? value : (items.find((item) => !item.disabled) ?? items[0])?.id;

  // The row scrolls sideways inside itself; keep the selected item in sight without moving the page.
  useEffect(() => {
    const row = rowRef.current;
    const selected = row?.querySelector<HTMLElement>('[data-selected="true"]');
    if (!row || !selected) return;
    const end = selected.offsetLeft + selected.offsetWidth;
    if (selected.offsetLeft < row.scrollLeft) row.scrollLeft = selected.offsetLeft;
    else if (end > row.scrollLeft + row.clientWidth) row.scrollLeft = end - row.clientWidth;
  }, [value, items.length]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!roving || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const nodes = Array.from(rowRef.current?.querySelectorAll<HTMLElement>(ITEM) ?? []);
    const at = nodes.findIndex((node) => node === event.target);
    if (at < 0) return;
    const next = nextIconBarIndex(event.key, at, nodes.length);
    if (next === null) return;
    event.preventDefault();
    nodes[next]?.focus();
    const item = items[next];
    // Button tabs activate with focus; a link or an action waits for Enter.
    if (mode === 'tabs' && !asLinks && item && !item.disabled) onPick?.(item.id);
  };

  const Row: ElementType = asLinks ? 'nav' : 'div';
  return (
    <Row
      ref={rowRef}
      className={['bf-iconbar', className].filter(Boolean).join(' ')}
      data-mode={mode}
      role={asLinks ? undefined : ROW_ROLE[mode]}
      aria-label={label}
      onKeyDown={onKeyDown}
      onBlur={(event: FocusEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocusedId(null);
      }}
    >
      {items.map((item, index) => {
        const selected = item.id === value;
        const shared = {
          className: 'bf-iconbar__item',
          'data-iconbar-item': item.id,
          'data-selected': selected ? 'true' : undefined,
          'data-shown': !item.icon || (mode !== 'actions' && (selected || ambiguous.has(iconName(item.icon)))) ? 'true' : undefined,
          title: item.title ?? item.label,
          tabIndex: !roving || item.id === tabStop ? 0 : -1,
          onFocus: () => setFocusedId(item.id),
          ...stateProps(mode, asLinks, selected),
        };
        const body = (
          <>
            {item.icon && <Icon source={item.icon} size={16} />}
            <span className="bf-iconbar__label">{item.label}</span>
            {item.badge}
          </>
        );
        const caption = item.group && item.group !== items[index - 1]?.group ? item.group : undefined;
        return (
          <Fragment key={item.id}>
            {caption && <span className="bf-iconbar__caption" role="presentation">{caption}</span>}
            {item.href == null ? (
              <button
                type="button"
                {...shared}
                aria-disabled={item.disabled || undefined}
                onClick={() => { if (!item.disabled) onPick?.(item.id); }}
              >
                {body}
              </button>
            ) : item.disabled ? (
              // Not an anchor: one that looks disabled can still be followed by keyboard or middle-click.
              <span {...shared} role="link" aria-disabled="true">{body}</span>
            ) : (
              <LinkTag {...shared} href={item.href} onClick={() => onPick?.(item.id)}>{body}</LinkTag>
            )}
          </Fragment>
        );
      })}
    </Row>
  );
}
