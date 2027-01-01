'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { IconBar, type IconBarItem } from './IconBar';

export interface IconBarDangerProps {
  /** What the fold is called ("Danger zone"). */
  label: string;
  items: readonly IconBarItem[];
  /** It stands on its own under a form, not at the end of a row: its name and its actions' names are always in sight. */
  block?: boolean | undefined;
  /** What the action takes away, or why it cannot be used now: read before the action, once the fold is open. */
  note?: ReactNode;
}

/**
 * What a row of actions cannot take back, at the end of the row and folded away: deleting is never one press from Duplicate.
 * The items are in the DOM while it is closed, and each is drawn as dangerous. Using one folds it away again, and focus that was
 * inside goes to the fold's own button first: a dialog the action opens then gives it back to something on show.
 * Looks live in `iconBar.css`.
 */
export function IconBarDanger({ label, items, block = false, note }: IconBarDangerProps) {
  const fold = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => {
    const box = fold.current;
    if (!box) return;
    if (box.contains(document.activeElement)) box.querySelector('summary')?.focus({ preventScroll: true });
    box.open = false;
  };
  return (
    <details ref={fold} className="bf-iconbar bf-iconbar__danger" data-mode="actions" data-block={block ? '' : undefined} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="bf-iconbar__item" title={label} data-selected={open ? 'true' : undefined} data-shown={block ? 'true' : undefined}>
        <Icon source="warning" size={16} />
        <span className="bf-iconbar__label">{label}</span>
      </summary>
      {note ? <p className="bf-iconbar__note">{note}</p> : null}
      <IconBar mode="actions" label={null} value={null} items={items.map((item) => ({
        ...item, tone: 'danger' as const, shown: block || item.shown, run: () => { close(); item.run?.(); },
      }))} />
    </details>
  );
}
