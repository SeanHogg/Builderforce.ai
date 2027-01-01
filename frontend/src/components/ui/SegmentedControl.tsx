// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { IconBar } from '@builderforce/design-system/react';
import type { IconName } from './Icon';
import styles from './SegmentedControl.module.css';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  /** With one, the option is its icon until it is chosen. Without one it is always its text. */
  icon?: IconName;
}

/**
 * ONE choice out of a few, typed by its values: `<IconBar mode="toggle">`, which owns the look, the keyboard and the
 * accessible names. Used for the Studio All / Making / Live filter and the account menu's Dark / Light / System switch.
 * Not for view switching that owns a panel: that is `<IconBar>` in its `tabs` mode.
 */
export function SegmentedControl<T extends string>({ options, value, onChange, ariaLabel, block = false }: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  /** Fill the container (a menu row) instead of hugging the options. */
  block?: boolean;
}) {
  return (
    <IconBar
      mode="toggle"
      label={ariaLabel}
      className={block ? styles.block : undefined}
      value={value}
      onPick={(id) => onChange(id as T)}
      items={options.map((option) => ({ id: option.value, label: option.label, icon: option.icon }))}
    />
  );
}
