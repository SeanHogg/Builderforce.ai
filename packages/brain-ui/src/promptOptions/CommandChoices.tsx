/**
 * The values a composer command's arguments and flags accept — `/help starter-kit` lists
 * every kit and every `--with` extra from the registry's own `choices`, never hand-written
 * copy. Presentational; renders nothing for an entry that has no choices.
 */
import type { ComposerCommandChoice, ComposerHelpEntry } from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsLabels } from './types';

export interface CommandChoicesProps {
  entry: Pick<ComposerHelpEntry, 'id' | 'args' | 'flags'>;
  labels: Pick<PromptOptionsLabels, 'commandValues' | 'commandOpenValue'>;
}

interface ChoiceGroup {
  key: string;
  heading: string;
  choices: ComposerCommandChoice[];
  open: boolean;
}

function groupsOf(entry: CommandChoicesProps['entry'], template: string): ChoiceGroup[] {
  const groups: ChoiceGroup[] = [];
  for (const arg of entry.args) {
    if (arg.choices?.length) {
      groups.push({ key: `arg:${arg.name}`, heading: template.replace('{name}', arg.name), choices: arg.choices, open: arg.open === true });
    }
  }
  for (const flag of entry.flags) {
    if (flag.choices?.length) {
      groups.push({ key: `flag:${flag.name}`, heading: template.replace('{name}', `--${flag.name}`), choices: flag.choices, open: false });
    }
  }
  return groups;
}

export function CommandChoices({ entry, labels }: CommandChoicesProps) {
  const groups = groupsOf(entry, labels.commandValues);
  if (groups.length === 0) return null;
  return (
    <div className="bf-pmenu__choices">
      {groups.map((group) => (
        <div key={group.key} className="bf-pmenu__choice-group">
          <span className="bf-pmenu__choice-head">{group.heading}</span>
          <ul className="bf-pmenu__choice-list">
            {group.choices.map((choice) => (
              <li key={choice.value} className="bf-pmenu__choice">
                <code>{choice.value}</code>
                {choice.label !== undefined && choice.label !== choice.value && (
                  <span className="bf-pmenu__desc">{choice.label}</span>
                )}
              </li>
            ))}
          </ul>
          {group.open && <span className="bf-pmenu__desc">{labels.commandOpenValue}</span>}
        </div>
      ))}
    </div>
  );
}
