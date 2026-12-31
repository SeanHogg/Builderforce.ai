import { useId } from 'react';
import { useRovingRadioGroup, type RovingRadioItemProps } from '../useRovingRadioGroup';
import type { AgentControl } from './agentRows';

export interface RadioColumn {
  /** The radios' ids, for the caption's `aria-owns`. */
  owns: string;
  /** Props of the radio in row `row`. */
  itemProps: (row: number) => { id: string } & Partial<RovingRadioItemProps<HTMLButtonElement>>;
}

/**
 * One radio group drawn as a COLUMN of the agent list: its radios sit in different rows, so the column's caption owns them by
 * id, and the shared roving-radio keyboard model walks the ones that can be picked.
 */
export function useRadioColumn(controls: readonly (AgentControl | undefined)[]): RadioColumn {
  const base = useId();
  const idOf = (row: number) => `${base}-${row}`;
  const pickable = controls.flatMap((control, row) => (control && !control.disabled ? [row] : []));
  const { itemProps } = useRovingRadioGroup(pickable.length, pickable.findIndex((row) => controls[row]?.checked));
  return {
    owns: controls.flatMap((control, row) => (control ? [idOf(row)] : [])).join(' '),
    itemProps: (row) => {
      const index = pickable.indexOf(row);
      return { id: idOf(row), ...(index === -1 ? {} : itemProps(index)) };
    },
  };
}
