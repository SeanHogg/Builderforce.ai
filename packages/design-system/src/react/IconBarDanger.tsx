'use client';

import { useState } from 'react';
import { Icon } from './Icon';
import { IconBar, type IconBarItem } from './IconBar';

/**
 * What a row of actions cannot take back, at the end of the row and folded away: deleting is never one press from Duplicate.
 * The items are in the DOM while it is closed, and each is drawn as dangerous. Looks live in `iconBar.css`.
 */
export function IconBarDanger({ label, items }: { /** What the fold is called ("Danger zone"). */ label: string; items: readonly IconBarItem[] }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="bf-iconbar bf-iconbar__danger" data-mode="actions" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="bf-iconbar__item" title={label} data-selected={open ? 'true' : undefined}>
        <Icon source="warning" size={16} />
        <span className="bf-iconbar__label">{label}</span>
      </summary>
      <IconBar mode="actions" label={label} value={null} items={items.map((item) => ({ ...item, tone: 'danger' as const }))} />
    </details>
  );
}
