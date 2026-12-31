/**
 * The Agents tab's ONE list: BuilderForce with its model lines, every agent that can run, and the rest folded into one line.
 * `agentRows` decides what each row says and offers; this draws it and turns a click into the policy or the persona value the
 * run already routes.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  pinAgentRole,
  pinRoleModel,
  setAgentAllowed,
  type AgentFlowPolicy,
  type ModelIdentityContext,
} from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsInferenceMode } from '../inferenceMode/types';
import { fill } from '../spend/format';
import { AgentModelLines } from './AgentModelLines';
import { AgentRow, type AgentRadioColumns } from './AgentRow';
import { agentListView, COLUMN_CAPTION, type AgentColumn, type AgentRowView } from './agentRows';
import type { PromptOptionsAgents } from './agentsTypes';
import type { PromptOptionsMode } from './modeTypes';
import type { PromptOptionsModel } from './ModelPane';
import type { ComposerMenuSection } from './PromptOptionsMenu';
import type { PromptOptionsLabels } from './types';
import type { AgentsModel } from './useAgentsModel';
import { useRadioColumn } from './useRadioColumn';

export interface AgentListProps {
  labels: PromptOptionsLabels;
  agents?: PromptOptionsAgents;
  agentsModel: AgentsModel;
  mode?: PromptOptionsMode;
  model?: PromptOptionsModel;
  identity: ModelIdentityContext;
  inUse: { name: string; detail: string } | null;
  inferenceMode?: PromptOptionsInferenceMode;
  commit: (policy: AgentFlowPolicy) => void;
  focusSection?: ComposerMenuSection;
  onSectionFocused: () => void;
  close: () => void;
}

/** A column's caption; over a radio column it is also the radio group that owns that column's radios. */
function Caption({ text, owns }: { text: string; owns?: string }) {
  return owns ? <span role="radiogroup" aria-label={text} aria-owns={owns}><span aria-hidden="true">{text}</span></span> : <span>{text}</span>;
}

export function AgentList({
  labels, agents, agentsModel, mode, model, identity, inUse, inferenceMode, commit, focusSection, onSectionFocused, close,
}: AgentListProps) {
  const selection = model?.selection;
  const view = useMemo(
    () => agentListView({ agents, agentsModel, mode, selection, inUse, identity, labels }),
    [agents, agentsModel, mode, selection, inUse, identity, labels],
  );
  const { columns, brain, modelLines, folded, note } = view;
  const [unfolded, setUnfolded] = useState(false);
  const rows = [brain, ...view.agents, ...(unfolded ? folded : [])];
  const radios: AgentRadioColumns = {
    leads: useRadioColumn(rows.map((row) => row.leads)),
    executor: useRadioColumn(rows.map((row) => row.controls.executor)),
    reviewer: useRadioColumn(rows.map((row) => row.controls.reviewer)),
  };

  // A deep link asks for the model; an agent that brings its own has no line to open, so the list itself takes the focus.
  const ref = useRef<HTMLDivElement>(null);
  const noLines = modelLines.length === 0;
  useEffect(() => {
    if (!focusSection || !noLines) return;
    ref.current?.scrollIntoView?.({ block: 'nearest' });
    ref.current?.focus();
    onSectionFocused();
  }, [focusSection, noLines, onSectionFocused]);

  const policy = agents?.flow;
  const onControl = (row: AgentRowView, column: AgentColumn) => {
    if (!policy) return;
    if (column === 'helps') commit(setAgentAllowed(policy, row.id, !row.controls.helps?.checked));
    else if (agentsModel.plan) commit(pinAgentRole(policy, agentsModel.plan, column, row.id));
  };
  const drawRow = (row: AgentRowView, index: number) => (
    <AgentRow
      key={row.choice}
      row={row}
      index={index}
      columns={columns}
      radios={radios}
      onLead={(picked) => agents?.coordinator?.onChange(picked.choice)}
      onControl={onControl}
    />
  );
  const listed = 1 + view.agents.length;

  return (
    <div ref={ref} tabIndex={-1} role="group" className="bf-agents__list" data-section="coordinator" aria-label={labels.agentsTab}>
      {(brain.leads || columns.length > 0) && (
        <div className="bf-agents__cols">
          <span className="bf-agents__colLead">{brain.leads && <Caption text={labels.agentsLeads} owns={radios.leads.owns} />}</span>
          {columns.map((column) => (
            <span key={column} className="bf-agents__cell">
              <Caption text={labels[COLUMN_CAPTION[column]]} {...(column === 'helps' ? {} : { owns: radios[column].owns })} />
            </span>
          ))}
        </div>
      )}
      {drawRow(brain, 0)}
      {model && !noLines && (
        <AgentModelLines
          lines={modelLines}
          labels={labels}
          agentsModel={agentsModel}
          model={model}
          identity={identity}
          {...(inferenceMode ? { inferenceMode } : {})}
          onRoleModel={(role, picked) => { if (policy) commit(pinRoleModel(policy, role, picked)); }}
          focusSection={focusSection}
          onSectionFocused={onSectionFocused}
          close={close}
        />
      )}
      {rows.slice(1, listed).map((row, i) => drawRow(row, i + 1))}
      {folded.length > 0 && (
        <button type="button" className="bf-agents__fold" aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)}>
          <span className="bf-agents__caret" aria-hidden="true" />
          {fill(labels.agentsNotInstalledCount, { count: folded.length })}
        </button>
      )}
      {rows.slice(listed).map((row, i) => drawRow(row, listed + i))}
      {note && <p className="bf-agents__note">{note}</p>}
    </div>
  );
}
