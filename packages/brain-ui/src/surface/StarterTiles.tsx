import { HeaderIcon } from './SurfaceHeader';
import type { ReactNode } from 'react';

/**
 * The empty state's starting points — ONE tile and ONE group shape for every kind of
 * starter (onboarding, Work-mode jobs, "what are we making?" capabilities, the editor's
 * and Rovr's fixed starts), so the lists a person scans before the first message read
 * as one list on every host. Moved from the web Brain panel.
 *
 * A tile is a row (icon · label · one-line hint), not a card: in a ~340px docked column
 * cards showed two options above the fold; rows show the whole set. The grid is
 * `auto-fill` / `minmax(min(100%, 220px), 1fr)` — one column docked, up to three on a
 * full page, never overflowing a 360px viewport.
 */
export function StarterGroup({ heading, ariaLabel, children }: { heading: string; ariaLabel?: string; children: ReactNode }) {
  return (
    <section className="bf-starters">
      <h3 className="bf-starters__heading">{heading}</h3>
      <div role="group" aria-label={ariaLabel ?? heading} className="bf-starters__grid">
        {children}
      </div>
    </section>
  );
}

export interface StarterTileProps {
  /** The host's icon element (web `Icon`, an inline SVG) — never an emoji. */
  icon?: ReactNode;
  label: string;
  hint: string;
  onClick: () => void;
  /** Toggle tiles (a capability) show their armed state. */
  pressed?: boolean;
  disabled?: boolean;
}

export function StarterTile({ icon, label, hint, onClick, pressed, disabled }: StarterTileProps) {
  return (
    <button
      type="button"
      className="bf-starter"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      title={hint}
    >
      {icon != null && <span aria-hidden className="bf-starter__icon">{icon}</span>}
      <span className="bf-starter__text">
        <span className="bf-starter__label">{label}</span>
        <span className="bf-starter__hint">{hint}</span>
      </span>
    </button>
  );
}

export interface PromptStarter {
  id: string;
  label: string;
  prompt: string;
  icon?: ReactNode;
}

/** One set of editable prompts, shown as tiles before a turn and chips afterwards. */
export function promptSuggestions(items: readonly PromptStarter[], onPick: (text: string) => void) {
  return items.map(({ id, label, prompt }) => ({ id, label, onSelect: () => onPick(prompt) }));
}

export function PromptStarters({ heading, items, onPick }: {
  heading: string;
  items: readonly PromptStarter[];
  onPick: (text: string) => void;
}) {
  return (
    <StarterGroup heading={heading}>
      {items.map(({ id, label, prompt, icon }) => (
        <StarterTile
          key={id}
          icon={icon ?? <HeaderIcon d="M12 2l2.8 7.2L22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8Z" />}
          label={label}
          hint={prompt}
          onClick={() => onPick(prompt)}
        />
      ))}
    </StarterGroup>
  );
}
