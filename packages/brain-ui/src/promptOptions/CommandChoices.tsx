/**
 * The values a composer command's arguments and flags accept — `/help starter-kit` lists
 * every kit and every `--with` extra from the registry's own `choices`, never hand-written
 * copy. Presentational; renders nothing for an entry that has no choices.
 */
import type { ComposerCommandChoice, ComposerHelpEntry } from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsLabels } from './types';

export interface CommandChoicesProps {
  entry: Pick<ComposerHelpEntry, 'id' | 'args' | 'flags'>;
  labels: Pick<PromptOptionsLabels, 'commandValues' | 'commandOpenValue' | 'commandOpenPath'>;
}

interface ChoiceGroup {
  key: string;
  heading: string;
  choices: ComposerCommandChoice[];
  /** What else the argument accepts, worded; undefined for a closed list. */
  openNote?: string;
}

/** The note beside an open argument: its own hint's label when the host has one, else the generic one. */
function openNoteOf(openHint: string | undefined, labels: CommandChoicesProps['labels']): string {
  const hints: Record<string, string> = { commandOpenPath: labels.commandOpenPath };
  return (openHint !== undefined ? hints[openHint] : undefined) ?? labels.commandOpenValue;
}

function groupsOf(entry: CommandChoicesProps['entry'], labels: CommandChoicesProps['labels']): ChoiceGroup[] {
  const groups: ChoiceGroup[] = [];
  for (const arg of entry.args) {
    const choices = arg.choices?.filter((choice) => !choice.hidden) ?? [];
    if (choices.length > 0) {
      groups.push({
        key: `arg:${arg.name}`,
        heading: labels.commandValues.replace('{name}', arg.name),
        choices,
        ...(arg.open === true ? { openNote: openNoteOf(arg.openHint, labels) } : {}),
      });
    }
  }
  for (const flag of entry.flags) {
    if (flag.choices?.length) {
      groups.push({ key: `flag:${flag.name}`, heading: labels.commandValues.replace('{name}', `--${flag.name}`), choices: flag.choices });
    }
  }
  return groups;
}

export function CommandChoices({ entry, labels }: CommandChoicesProps) {
  const groups = groupsOf(entry, labels);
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
          {group.openNote !== undefined && <span className="bf-pmenu__desc">{group.openNote}</span>}
        </div>
      ))}
    </div>
  );
}
