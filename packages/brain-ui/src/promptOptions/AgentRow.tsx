import { DEFAULT_PERSONA } from '@seanhogg/builderforce-brain-embedded';
import { Avatar } from '../ParticipantBadge';
import { IconBolt } from '../picker/PickerShell';
import type { AgentColumn, AgentControl, AgentRowView } from './agentRows';
import type { RadioColumn } from './useRadioColumn';

/** The radio groups a row's radios belong to, one per column that is a choice of one agent. */
export type AgentRadioColumns = Record<'leads' | Exclude<AgentColumn, 'helps'>, RadioColumn>;

/** One agent: whether it leads, its name and what it does, and its control in each column. Presentational. */
export function AgentRow({ row, index, columns, radios, onLead, onControl }: {
  row: AgentRowView;
  /** Its place in the list, which names its radio in each column. */
  index: number;
  columns: readonly AgentColumn[];
  radios: AgentRadioColumns;
  onLead: (row: AgentRowView) => void;
  onControl: (row: AgentRowView, column: AgentColumn) => void;
}) {
  const radio = (control: AgentControl, column: RadioColumn, onPick: () => void) => (
    <button
      {...column.itemProps(index)}
      type="button"
      role="radio"
      aria-checked={control.checked}
      aria-label={control.label}
      disabled={control.disabled}
      className="bf-agents__radio"
      onClick={() => { if (!control.checked) onPick(); }}
    />
  );
  const cell = (column: AgentColumn) => {
    const control = row.controls[column];
    if (!control) return null;
    if (column !== 'helps') return radio(control, radios[column], () => onControl(row, column));
    return (
      <button
        type="button"
        role="switch"
        aria-checked={control.checked}
        aria-label={control.label}
        disabled={control.disabled}
        className="bf-agents__switch"
        onClick={() => onControl(row, column)}
      >
        <span className={`bf-agents__toggle${control.checked ? ' is-on' : ''}`} aria-hidden="true" />
      </button>
    );
  };
  return (
    <div className={`bf-agents__row${row.leads?.checked ? ' is-leading' : ''}`} data-agent={row.choice}>
      {row.leads && radio(row.leads, radios.leads, () => onLead(row))}
      {row.choice === DEFAULT_PERSONA ? <span className="bf-agents__mark" aria-hidden="true"><IconBolt /></span> : <Avatar name={row.name} agentRef={row.id} size={24} />}
      <span className="bf-agents__name">
        {row.name}
        <span className="bf-agents__state">{row.state}</span>
      </span>
      {columns.map((column) => <span key={column} className="bf-agents__cell">{cell(column)}</span>)}
    </div>
  );
}
