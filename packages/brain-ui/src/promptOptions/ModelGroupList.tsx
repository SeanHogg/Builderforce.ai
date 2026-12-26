/**
 * The model list the Agents tab shows: the rows `buildModelItems` makes, grouped by who they belong to
 * (brain-embedded's `groupModelItems`, which also applies the viewer's account state). One row component, shared with
 * the flat list `ModelPane` still renders for a host that wires no account state.
 */
import {
  modelCategoryLabel,
  type ModelGroup,
  type ModelGroupSection,
  type ModelItem,
} from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsLabels } from './types';

const GROUP_LABEL = {
  builderforce: 'agentsGroupBuilderforce',
  device: 'agentsGroupDevice',
  logins: 'agentsGroupLogins',
  accounts: 'agentsGroupAccounts',
  workspace: 'agentsGroupWorkspace',
} as const satisfies Record<ModelGroup, keyof PromptOptionsLabels>;

export function modelGroupLabel(group: ModelGroup, labels: PromptOptionsLabels): string {
  return labels[GROUP_LABEL[group]];
}

/** One model row (also used by the flat list). An `unavailable` one shows its reason and cannot be picked; it is
 *  `aria-disabled`, not `disabled`, so the keyboard still reaches it and a screen reader says why. */
export function ModelOption({ item, active, labels, onPick }: {
  item: ModelItem;
  active: boolean;
  labels: PromptOptionsLabels;
  onPick: (item: ModelItem) => void;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      aria-disabled={item.unavailable}
      className={`bf-pmenu__option${active ? ' is-active' : ''}${item.unavailable ? ' is-locked' : ''}`}
      title={item.title}
      onClick={() => { if (!item.unavailable) onPick(item); }}
    >
      <span className="bf-pmenu__optName">{item.label}</span>
      <span className="bf-pmenu__optTag">{modelCategoryLabel(item.category, labels)}</span>
      {item.detail ? <span className="bf-pmenu__optDetail">{item.detail}</span> : null}
    </button>
  );
}

export function ModelGroupList({ sections, activeKey, labels, onPick }: {
  sections: readonly ModelGroupSection[];
  activeKey: string;
  labels: PromptOptionsLabels;
  onPick: (item: ModelItem) => void;
}) {
  return (
    <div className="bf-pmenu__list" role="listbox" aria-label={labels.chooseModel}>
      {sections.map((section) => (
        <div key={section.group} role="group" aria-label={modelGroupLabel(section.group, labels)}>
          <div className="bf-pmenu__group" aria-hidden="true">{modelGroupLabel(section.group, labels)}</div>
          {section.items.map((item) => (
            <ModelOption key={item.key} item={item} active={item.key === activeKey} labels={labels} onPick={onPick} />
          ))}
          {section.poolPinsLocked && (
            <div className="bf-pmenu__option is-locked" role="option" aria-selected="false" aria-disabled="true">
              <span className="bf-pmenu__optName">{labels.agentsPinPool}</span>
              <span className="bf-pmenu__optTag">{labels.agentsProBadge}</span>
              <span className="bf-pmenu__optDetail">{labels.agentsFreeHint}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
