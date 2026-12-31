import { useRovingRadioGroup } from '../useRovingRadioGroup';

export interface SegmentChoice<T extends string> {
  value: T;
  label: string;
  /** Tooltip: what the choice means. */
  hint?: string;
  icon?: string;
}

/** One choice out of a few, side by side (Chat | Work, Auto Flow | Manual). Wraps when a host offers more than fit. */
export function Segment<T extends string>({ label, value, choices, onChange }: {
  label: string;
  value: T;
  choices: readonly SegmentChoice<T>[];
  onChange: (value: T) => void;
}) {
  const { itemProps } = useRovingRadioGroup(choices.length, choices.findIndex((choice) => choice.value === value));
  return (
    <div className="bf-agents__seg" role="radiogroup" aria-label={label}>
      {choices.map((choice, index) => (
        <button
          key={choice.value}
          {...itemProps(index)}
          type="button"
          role="radio"
          aria-checked={choice.value === value}
          title={choice.hint}
          className={`bf-agents__segBtn${choice.value === value ? ' is-active' : ''}`}
          onClick={() => { if (choice.value !== value) onChange(choice.value); }}
        >
          {choice.icon && <span aria-hidden="true">{choice.icon} </span>}
          {choice.label}
        </button>
      ))}
    </div>
  );
}
