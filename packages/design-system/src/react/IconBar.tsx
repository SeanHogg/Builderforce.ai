'use client';

import { Fragment, useEffect, useRef, useState, type ElementType, type FocusEvent, type KeyboardEvent, type ReactElement, type ReactNode, type Ref } from 'react';
import { nextIconBarIndex } from '../iconBarModel';
import { iconName } from '../icons';
import { Icon } from './Icon';

export { nextIconBarIndex, type RovingAxis } from '../iconBarModel';

/**
 * THE row of icon controls. Three uses, one look:
 *
 *  - `tabs`    which view you are in. The selected item shows icon + text, the rest the icon only.
 *              All items with an `href` → a navigation landmark of links; otherwise a tablist of buttons.
 *  - `toggle`  independent or exclusive on/off choices (`aria-pressed`).
 *  - `actions` icon only; the text appears on hover, on focus, while the item's panel is open and while it is on.
 *
 * The label is ALWAYS in the DOM (hidden visually, never removed), so every item has an accessible name.
 * Looks live in `iconBar.css`, drawn from the `--bf-*` tokens.
 */
export type IconBarMode = 'tabs' | 'toggle' | 'actions';

/** `data-*` hooks a host puts on a row or an item (test ids, walkthrough anchors). */
export type IconBarData = Readonly<Record<`data-${string}`, string | undefined>>;

export interface IconBarItem {
  id: string;
  label: string;
  /** Registry name or legacy glyph; an element for artwork that moves. Without one the label is always visible. */
  icon?: string | ReactElement<unknown> | undefined;
  /** Makes the item a link, drawn with `linkAs`. */
  href?: string | undefined;
  badge?: ReactNode;
  /** Stays visible and focusable, but does nothing. `title` says why. */
  disabled?: boolean | undefined;
  /** Tooltip; the label when omitted. */
  title?: string | undefined;
  /** Caption drawn before the first item of each group. */
  group?: string | undefined;
  /** The accessible name where the label alone does not say it ("Hide chat One"). */
  name?: string | undefined;
  /** Always draws the text: the item IS its text (a chat's name, a speed). */
  shown?: boolean | undefined;
  /** `actions` and `toggle`: on or off on its own (`aria-pressed`), so several can be on at once (bold and italic). */
  pressed?: boolean | undefined;
  /**
   * The label while it is `pressed`, for an item that then says what pressing it does now ("Lock" → "Unlock"). Its words tell the
   * state, so it looks on but never reports `aria-pressed`: "Unlock, pressed" would say the opposite of what it does.
   * Give this instead of a `label` that changes with `pressed`.
   */
  onLabel?: string | undefined;
  /** `actions`: it opens something while it is the row's `value`, so it also says when that is closed (`aria-expanded="false"`). */
  expands?: boolean | undefined;
  /** `actions`, with `expands`: what it opens is open, for a row where several things can be open at once (the row's `value` is one). */
  open?: boolean | undefined;
  /** What picking this item does, for a row whose items do different things. Runs before the row's `onPick`. */
  run?: (() => void) | undefined;
  /** `danger` stops something; `unset` is offered but not set up yet (dashed). */
  tone?: 'danger' | 'unset' | undefined;
  /** The tab's own id and the id of the panel it controls. */
  domId?: string | undefined;
  controls?: string | undefined;
  data?: IconBarData | undefined;
  buttonRef?: Ref<HTMLButtonElement> | undefined;
}

export interface IconBarProps {
  /** Accessible name of the row. `null` inside something that already says it (a fold): the row then has no role or name of its own. */
  label: string | null;
  items: readonly IconBarItem[];
  /** Selected tab / pressed toggle / open action. `null` when none is. */
  value: string | null;
  onPick?: ((id: string) => void) | undefined;
  mode?: IconBarMode | undefined;
  /** A column: Up / Down move, and an action's text opens beside the column instead of widening it. */
  orientation?: 'horizontal' | 'vertical' | undefined;
  /** `tabs`: an arrow key only moves focus, and Enter or Space picks. For a tab that writes, closes its row or moves the page. */
  manual?: boolean | undefined;
  /** `toggle`: the items are the steps of a process, and the selected one is where it stands (`aria-current="step"`, not a pressed choice). */
  steps?: boolean | undefined;
  /** The host's link component (`next/link`); this package imports no router. */
  linkAs?: ElementType | undefined;
  className?: string | undefined;
  data?: IconBarData | undefined;
}

const ROW_ROLE = { tabs: 'tablist', toggle: 'group', actions: 'toolbar' } as const;
const ITEM = '[data-iconbar-item]';

/** The glyphs more than one item draws: such an item keeps its label, because its icon cannot tell it apart. */
function sharedGlyphs(items: readonly IconBarItem[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const { icon } of items) {
    if (typeof icon !== 'string' || !icon) continue;
    const glyph = iconName(icon);
    if (seen.has(glyph)) shared.add(glyph);
    seen.add(glyph);
  }
  return shared;
}

/** The ARIA state an item carries: by the row it is in (its mode, a row of links, a row of steps), and by whether it is open or pressed. */
function stateProps(
  { mode, asLinks, steps }: { mode: IconBarMode; asLinks: boolean; steps: boolean },
  { open, pressed, expands }: { open: boolean; pressed: boolean | undefined; expands: boolean | undefined },
): Record<string, string | boolean | undefined> {
  if (asLinks) return { 'aria-current': open ? 'page' : undefined };
  if (mode === 'tabs') return { role: 'tab', 'aria-selected': open };
  if (mode === 'toggle' && steps) return { 'aria-current': open ? 'step' : undefined };
  if (mode === 'toggle') return { 'aria-pressed': open || pressed === true };
  return { 'aria-expanded': open || (expands ? false : undefined), 'aria-pressed': pressed };
}

export function IconBar({ label, items, value, onPick, mode = 'tabs', orientation = 'horizontal', manual = false, steps = false, linkAs: LinkTag = 'a', className, data }: IconBarProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const asLinks = mode === 'tabs' && items.length > 0 && items.every((item) => item.href != null);
  const roving = mode !== 'toggle';
  const vertical = orientation === 'vertical';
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

  const pick = (item: IconBarItem) => {
    if (item.disabled) return;
    item.run?.();
    onPick?.(item.id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!roving || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const nodes = Array.from(rowRef.current?.querySelectorAll<HTMLElement>(ITEM) ?? []);
    const at = nodes.findIndex((node) => node === event.target);
    if (at < 0) return;
    const next = nextIconBarIndex(event.key, at, nodes.length, orientation);
    if (next === null) return;
    event.preventDefault();
    nodes[next]?.focus();
    const item = items[next];
    // Button tabs activate with focus; a link, an action or a `manual` tab waits for Enter.
    if (mode === 'tabs' && !asLinks && !manual && item) pick(item);
  };

  return (
    <div
      {...data}
      ref={rowRef}
      className={['bf-iconbar', className].filter(Boolean).join(' ')}
      data-mode={mode}
      data-orientation={vertical ? 'vertical' : undefined}
      role={label === null ? undefined : asLinks ? 'navigation' : ROW_ROLE[mode]}
      aria-label={label ?? undefined}
      aria-orientation={label !== null && vertical && roving && !asLinks ? 'vertical' : undefined}
      onKeyDown={onKeyDown}
      onBlur={(event: FocusEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocusedId(null);
      }}
    >
      {items.map((item, index) => {
        const open = item.id === value || (mode === 'actions' && item.open === true);
        const selected = open || item.pressed === true;
        // A fixed `name` is what a screen reader hears, so nothing it hears flips and the state still needs `aria-pressed`.
        const flips = item.onLabel !== undefined && item.name === undefined;
        const text = (selected ? item.onLabel : undefined) ?? item.label;
        const shown = item.shown || !item.icon || (mode !== 'actions' && selected) || (typeof item.icon === 'string' && ambiguous.has(iconName(item.icon)));
        const shared = {
          ...item.data,
          id: item.domId,
          className: 'bf-iconbar__item',
          'data-iconbar-item': item.id,
          'data-selected': selected ? 'true' : undefined,
          'data-shown': shown ? 'true' : undefined,
          'data-tone': item.tone,
          'aria-label': item.name,
          'aria-controls': item.controls,
          title: item.title ?? text,
          tabIndex: !roving || item.id === tabStop ? 0 : -1,
          onFocus: () => setFocusedId(item.id),
          ...stateProps({ mode, asLinks, steps }, { open, pressed: item.pressed, expands: item.expands }),
          ...(flips ? { 'aria-pressed': undefined } : {}),
        };
        const body = (
          <>
            {item.icon && <Icon source={item.icon} size={16} />}
            <span className="bf-iconbar__label">{text}</span>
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
                ref={item.buttonRef}
                aria-disabled={item.disabled || undefined}
                onClick={() => pick(item)}
              >
                {body}
              </button>
            ) : item.disabled ? (
              // Not an anchor: one that looks disabled can still be followed by keyboard or middle-click.
              <span {...shared} role="link" aria-disabled="true">{body}</span>
            ) : (
              <LinkTag {...shared} href={item.href} onClick={() => pick(item)}>{body}</LinkTag>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
