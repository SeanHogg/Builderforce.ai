import { useTranslations } from 'next-intl';
import type { AgentDuty } from '@/lib/sessionAgents/agentDuty';
import type { DutyState } from './useAgentDuty';
import styles from './sessionAgents.module.css';

/** Save: what would be stored, in short, and whether it is. */
export function AgentSaveSummary({ name, duty, state }: { name: string; duty: AgentDuty; state: DutyState }) {
  const t = useTranslations('sessionAgents.save');
  const tAccess = useTranslations('sessionAgents.access');
  const rows: ReadonlyArray<readonly [label: string, value: string]> = [
    [t('does'), duty.instructions.trim() || t('empty')],
    [t('doneWhen'), t('criteria', { count: duty.acceptance.filter(({ text }) => text.trim()).length })],
    [tAccess('title'), `${tAccess(`level.${duty.access.default}`)} · ${t('objects', { count: Object.keys(duty.access.objects).length })}`],
    [t('model'), duty.model ?? t('modelAuto')],
  ];
  return (
    <div className={styles.pane}>
      <p>{t(`explain.${state}`, { name })}</p>
      <dl className={styles.facts}>
        {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </div>
  );
}
