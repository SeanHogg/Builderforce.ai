import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Select } from '@/components/Select';
import { Button, LabelField } from '@/components/ui';
import { ASKABLE_TOOLS, toolLabelKey } from '@/lib/sessionAgents/agentDuty';
import type { ObjectAccessLevel, SessionAgentAccess } from '@/lib/sessionAgentsApi';
import { useBoardObjectNames } from './useBoardObjectNames';
import styles from './sessionAgents.module.css';

const OBJECT_LEVELS = ['read', 'edit', 'ask'] as const satisfies readonly ObjectAccessLevel[];
const DEFAULT_LEVELS = ['ask', 'edit', 'read', 'none'] as const satisfies readonly SessionAgentAccess['default'][];

export interface BoardObjectName { id: string; name: string }

interface AgentAccessFieldsProps {
  access: SessionAgentAccess;
  /** The board's objects, to name and to choose from. */
  objects: readonly BoardObjectName[];
  onChange: (access: SessionAgentAccess) => void;
}

/** What an agent may do on the board: one rule for everything, and the objects that have their own. */
export function AgentAccessFields({ access, objects, onChange }: AgentAccessFieldsProps) {
  const t = useTranslations('sessionAgents.access');
  const [adding, setAdding] = useState('');
  // Access is kept by the id as the API stores it: lowercase.
  const named = Object.entries(access.objects);
  const boardName = useBoardObjectNames(objects);
  const nameOf = (id: string) => boardName(id) ?? t('gone');
  const asked = new Set(access.askFirst);
  const unnamed = objects.filter((object) => !(object.id.toLowerCase() in access.objects));
  const setObject = (id: string, level: ObjectAccessLevel) => onChange({ ...access, objects: { ...access.objects, [id]: level } });
  const removeObject = (id: string) => onChange({ ...access, objects: Object.fromEntries(named.filter(([other]) => other !== id)) });
  const toggleTool = (key: (typeof ASKABLE_TOOLS)[number]) => onChange({
    ...access, askFirst: asked.has(key) ? access.askFirst.filter((other) => other !== key) : [...access.askFirst, key],
  });

  return (
    <fieldset className={styles.group}>
      <legend>{t('title')}</legend>
      <LabelField label={t('default')}>
        <Select className={styles.select} aria-label={t('default')} value={access.default} onChange={(event) => onChange({ ...access, default: event.target.value as SessionAgentAccess['default'] })}>
          {DEFAULT_LEVELS.map((level) => <option key={level} value={level}>{t(`level.${level}`)}</option>)}
        </Select>
      </LabelField>
      {named.length > 0 && (
        <ul className={styles.rows}>
          {named.map(([id, level]) => (
            <li key={id} className={styles.objectRow}>
              <span className={styles.objectName}>{nameOf(id)}</span>
              <Select className={styles.select} aria-label={t('objectLevel', { object: nameOf(id) })} value={level} onChange={(event) => setObject(id, event.target.value as ObjectAccessLevel)}>
                {OBJECT_LEVELS.map((option) => <option key={option} value={option}>{t(`level.${option}`)}</option>)}
              </Select>
              <Button size="lg" variant="ghost" aria-label={t('removeObject', { object: nameOf(id) })} onClick={() => removeObject(id)}>{t('remove')}</Button>
            </li>
          ))}
        </ul>
      )}
      {unnamed.length > 0 && (
        <div className={styles.addRow}>
          <Select className={styles.select} aria-label={t('choose')} value={adding} onChange={(event) => setAdding(event.target.value)}>
            <option value="">{t('choose')}</option>
            {unnamed.map((object) => <option key={object.id} value={object.id.toLowerCase()}>{object.name}</option>)}
          </Select>
          <Button size="lg" disabled={!adding} onClick={() => { setObject(adding, 'edit'); setAdding(''); }}>{t('add')}</Button>
        </div>
      )}
      <details className={styles.more}>
        <summary>{t('askFirst', { count: access.askFirst.length })}</summary>
        {ASKABLE_TOOLS.map((key) => (
          <label key={key} className={styles.check}>
            <input type="checkbox" checked={asked.has(key)} onChange={() => toggleTool(key)} />
            {t(`tool.${toolLabelKey(key)}` as 'tool.objects_add')}
          </label>
        ))}
      </details>
    </fieldset>
  );
}
