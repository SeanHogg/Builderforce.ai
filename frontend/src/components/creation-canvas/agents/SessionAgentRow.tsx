import { useTranslations } from 'next-intl';
import type { SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import { AgentIcon } from './AgentIcon';
import styles from './sessionAgents.module.css';

interface SessionAgentRowProps {
  option: SessionAgentOption;
  /** The line under its name. */
  small: string;
  disabled?: boolean;
  onPick: (agentRef: string) => void;
}

/** One agent in a list of the Agents tab: its face, its name with a line under it, and the area it works for. */
export function SessionAgentRow({ option, small, disabled = false, onPick }: SessionAgentRowProps) {
  const t = useTranslations('sessionAgents.picker');
  return (
    <li>
      <button type="button" className={styles.agentRow} disabled={disabled} onClick={() => onPick(option.ref)}>
        <AgentIcon agentRef={option.ref} name={option.name} />
        <span className={styles.agentName}>
          <strong>{option.name}</strong>
          <small>{small}</small>
        </span>
        <span className={styles.state}>{option.area ? t(`section.${option.area}`) : t('noArea')}</span>
      </button>
    </li>
  );
}
