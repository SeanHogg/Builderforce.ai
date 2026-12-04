import type { ReactNode } from 'react';
import { Icon } from '@/components/ui/Icon';

export interface StartChoice {
  id: string;
  label: string;
  tagline: string;
  icon: ReactNode;
}

/** One thing a person can start, as a card. The grid around it styles it, so each host keeps its own tokens. */
export function StartChoiceCard({ choice, busy, disabled, busyLabel, onChoose }: {
  choice: StartChoice;
  busy: boolean;
  disabled: boolean;
  busyLabel: string;
  onChoose: () => void;
}) {
  return (
    <button type="button" disabled={disabled} onClick={onChoose} aria-busy={busy}>
      <span aria-hidden><Icon source={choice.icon} size={18} /></span>
      <b>{choice.label}</b>
      <small>{busy ? busyLabel : choice.tagline}</small>
    </button>
  );
}
