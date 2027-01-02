import { useTranslations } from 'next-intl';
import { Select } from '@/components/Select';
import {
  askStateOf, defaultChoice, isReadOnlyAccess, OBJECT_CHOICES, objectChoice, withAsk, withDefaultChoice, withObjectChoice, type ObjectChoice,
} from '@/lib/sessionAgents/agentAccess';
import { ASKABLE_TOOLS, toolLabelKey } from '@/lib/sessionAgents/agentDuty';
import type { SessionAgentAccess } from '@/lib/sessionAgentsApi';
import { useBoardObjectNames } from './useBoardObjectNames';
import styles from './sessionAgents.module.css';

export interface BoardObjectName { id: string; name: string }

interface AgentAccessFieldsProps {
  access: SessionAgentAccess;
  /** The board's objects: each has its row. */
  objects: readonly BoardObjectName[];
  onChange: (access: SessionAgentAccess) => void;
}

/** What an agent may do on the board: every object in one list, and whether it asks before it changes anything. */
export function AgentAccessFields({ access, objects, onChange }: AgentAccessFieldsProps) {
  const t = useTranslations('sessionAgents.access');
  const nameOnBoard = useBoardObjectNames(objects);
  // A rule outlives its object, and may belong to one this person cannot see: it stays in the list, so nothing applies unseen.
  const gone = Object.keys(access.objects).filter((id) => nameOnBoard(id) === null);
  const rows = [...objects, ...gone.map((id) => ({ id, name: t('gone') }))];
  const ask = askStateOf(access);
  const asksAll = ask === 'all';
  const readOnly = isReadOnlyAccess(access);
  const asked = new Set(access.askFirst);
  const toggleTool = (key: (typeof ASKABLE_TOOLS)[number]) => onChange({
    ...access, askFirst: asked.has(key) ? access.askFirst.filter((other) => other !== key) : [...access.askFirst, key],
  });

  return (
    <fieldset className={styles.group}>
      <legend>{t('title')}</legend>
      <AccessRow strong name={t('default')} label={t('defaultLevel')} choice={defaultChoice(access)} onChoose={(choice) => onChange(withDefaultChoice(access, choice))} />
      {rows.length > 0 && (
        <ul className={styles.objects}>
          {rows.map(({ id, name }) => (
            <li key={id}>
              <AccessRow name={name} label={t('objectLevel', { object: name })} choice={objectChoice(access, id)} onChoose={(choice) => onChange(withObjectChoice(access, id, choice))} />
            </li>
          ))}
        </ul>
      )}
      <label className={styles.check}>
        <input
          type="checkbox" role="switch" checked={asksAll} disabled={readOnly}
          ref={(box) => { if (box) box.indeterminate = ask === 'some'; }}
          onChange={() => onChange(withAsk(access, !asksAll))}
        />
        {t('ask')}
      </label>
      <details className={styles.more}>
        <summary>{t('askFirst', { count: asksAll ? ASKABLE_TOOLS.length : access.askFirst.length })}</summary>
        {ASKABLE_TOOLS.map((key) => (
          // While it asks about every change, each of these is asked about too.
          <label key={key} className={styles.check}>
            <input type="checkbox" checked={asksAll || asked.has(key)} disabled={asksAll} onChange={() => toggleTool(key)} />
            {t(`tool.${toolLabelKey(key)}` as 'tool.objects_add')}
          </label>
        ))}
      </details>
    </fieldset>
  );
}

function AccessRow({ name, label, choice, strong = false, onChoose }: {
  name: string;
  /** What the choice is called to somebody who cannot see the row. */
  label: string;
  choice: ObjectChoice;
  strong?: boolean;
  onChoose: (choice: ObjectChoice) => void;
}) {
  const t = useTranslations('sessionAgents.access');
  return (
    <div className={styles.objectRow}>
      <span className={styles.objectName}>{strong ? <strong>{name}</strong> : name}</span>
      <Select className={styles.select} aria-label={label} value={choice} onChange={(event) => onChoose(event.target.value as ObjectChoice)}>
        {OBJECT_CHOICES.map((option) => <option key={option} value={option}>{t(`level.${option}`)}</option>)}
      </Select>
    </div>
  );
}
