// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { Icon, type IconName } from './Icon';
import styles from './SegmentedControl.module.css';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

/**
 * THE segmented control — one labelled group of toggle buttons, exactly one pressed. Used for
 * the Studio All / Making / Live filter and the account menu's Dark / Light / System switch.
 * Every button is its own tab stop (`aria-pressed`, not a radio group, so no roving tabindex is
 * owed). Not for view switching that owns a panel: that is a `tablist` (`WorkspaceViewBar`).
 */
export function SegmentedControl<T extends string>({ options, value, onChange, ariaLabel, block = false }: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  /** Fill the container with equal-width options (a menu row) instead of hugging the labels. */
  block?: boolean;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className={`${styles.group}${block ? ` ${styles.block}` : ''}`}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={styles.option}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.icon && <Icon name={option.icon} size={14} />}
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  );
}
