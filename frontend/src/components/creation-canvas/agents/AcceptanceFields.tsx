import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import type { AcceptanceCriterion } from '@/lib/sessionAgentsApi';
import styles from './sessionAgents.module.css';

/** The API's limits. */
const CRITERIA_MAX = 30;
const TEXT_MAX = 500;

/** "Done when": the list a run is checked against, one sentence each. */
export function AcceptanceFields({ criteria, onChange }: { criteria: readonly AcceptanceCriterion[]; onChange: (criteria: AcceptanceCriterion[]) => void }) {
  const t = useTranslations('sessionAgents.acceptance');
  const list = useRef<HTMLUListElement>(null);
  const focusLast = useRef(false);
  useEffect(() => {
    if (!focusLast.current) return;
    focusLast.current = false;
    list.current?.querySelector<HTMLInputElement>('li:last-child input')?.focus();
  }, [criteria.length]);
  const add = () => {
    if (criteria.length >= CRITERIA_MAX) return;
    focusLast.current = true;
    onChange([...criteria, { id: crypto.randomUUID(), text: '' }]);
  };

  return (
    <fieldset className={styles.group}>
      <legend>{t('title')}</legend>
      <p className={styles.hint}>{t('hint')}</p>
      <ul className={styles.rows} ref={list}>
        {criteria.map(({ id, text }, index) => (
          <li key={id} className={styles.addRow}>
            <input
              className="ui-input" value={text} maxLength={TEXT_MAX} placeholder={t('placeholder')} aria-label={t('item', { number: index + 1 })}
              onChange={(event) => onChange(criteria.map((other) => (other.id === id ? { id, text: event.target.value } : other)))}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(); } }}
            />
            <Button size="lg" variant="ghost" aria-label={t('removeItem', { number: index + 1 })} onClick={() => onChange(criteria.filter((other) => other.id !== id))}>{t('remove')}</Button>
          </li>
        ))}
      </ul>
      <Button size="lg" onClick={add} disabled={criteria.length >= CRITERIA_MAX}>{t('add')}</Button>
    </fieldset>
  );
}
