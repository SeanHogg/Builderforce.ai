import { useTranslations } from 'next-intl';
import { IconBarDanger } from '@builderforce/design-system/react';
import { useConfirm } from '@/components/ConfirmProvider';
import styles from './sessionAgents.module.css';

interface AgentRemoveZoneProps {
  name: string;
  /** A run of it is open: it cannot be removed from under it. */
  running: boolean;
  saving: boolean;
  /** False: it could not be removed. */
  remove: () => Promise<boolean>;
  onRemoved: () => void;
}

/** Take the agent off the session, once the person has confirmed it. */
export function AgentRemoveZone({ name, running, saving, remove, onRemoved }: AgentRemoveZoneProps) {
  const t = useTranslations('sessionAgents');
  const confirm = useConfirm();
  const confirmed = async () => {
    if (!(await confirm({ message: t('danger.confirm', { name }), confirmLabel: t('danger.remove'), destructive: true }))) return;
    if (await remove()) onRemoved();
  };
  return (
    <div className={styles.danger}>
      <IconBarDanger block label={t('danger.title')} note={t(running ? 'danger.running' : 'danger.hint', { name })}
        items={[{ id: 'remove', label: t('danger.remove'), icon: 'trash', disabled: running || saving, run: () => void confirmed() }]} />
    </div>
  );
}
