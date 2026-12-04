// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import type { KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { PROMPT_PLACEMENT_OPTIONS, type CanvasPromptPlacement } from '@/lib/canvasPromptPlacement';
import styles from '../styles/studioHeader.module.css';

export interface PromptPlacementControlProps {
  value: CanvasPromptPlacement;
  onChange: (placement: CanvasPromptPlacement) => void;
  /** The Brain panel is a placement the prompt can be docked into. */
  dockAvailable: boolean;
}

const ARROW_STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Where the prompt sits: docked in Brain, floating over the board, or closed. */
export function PromptPlacementControl({ value, onChange, dockAvailable }: PromptPlacementControlProps) {
  const t = useTranslations('creationCanvas');
  const options = PROMPT_PLACEMENT_OPTIONS.filter((option) => option.id !== 'docked' || dockAvailable || value === 'docked');

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = ARROW_STEP[event.key];
    if (!step) return;
    const index = options.findIndex((option) => option.id === value);
    const next = options[(index + step + options.length) % options.length];
    if (!next) return;
    event.preventDefault();
    onChange(next.id);
    event.currentTarget.querySelector<HTMLElement>(`[data-placement-option="${next.id}"]`)?.focus();
  };

  return <div role="radiogroup" aria-label={t('promptPlacement.label')} className={styles.segmented} onKeyDown={onKeyDown}>
    {PROMPT_PLACEMENT_OPTIONS.map((option) => <button
      key={option.id}
      type="button"
      role="radio"
      className={styles.pill}
      aria-checked={value === option.id}
      tabIndex={value === option.id ? 0 : -1}
      disabled={!options.includes(option)}
      aria-label={t(option.labelKey)}
      title={t(option.labelKey)}
      data-placement-option={option.id}
      data-testid={`canvas-prompt-placement-${option.id}`}
      onClick={() => onChange(option.id)}
    ><Icon name={option.icon} size={14} /></button>)}
  </div>;
}
