// No 'use client' directive: rendered only inside the `CreationCanvas` and World page client boundaries.
import { useTranslations } from 'next-intl';
import styles from './slimPrompt.module.css';

/** The head of the prompt over the World: Brain, and a press opens its conversation with everything it has. */
export function PromptBrain({ onOpen }: { onOpen: () => void }) {
  const t = useTranslations('creationCanvas.wholeWorld'), tw = useTranslations('agentWorldShell');
  return <button type="button" className={styles.who} title={t('openBrain')} aria-label={t('openBrain')} data-testid="world-prompt-brain" onClick={onOpen}>
    <i aria-hidden="true" />{tw('brain')}
  </button>;
}
