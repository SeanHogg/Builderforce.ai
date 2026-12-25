/*
 * No `'use client'` here, for the reason `CanvasAppSurface.tsx` gives: it is imported only
 * from inside the `CreationCanvas` client boundary.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { StartChoiceCard, type StartChoice } from '@/components/creation-sessions/StartChoiceCard';
import { StarterKitPicker } from '@/components/creation-sessions/StarterKitPicker';
import { hasCodeWorkspace } from '@/lib/canvasBuildTools';
import { useLocalizedModalities } from '@/lib/useModalityCopy';
import { useCanvasProjectStarters } from '@/lib/useCanvasProjectStarters';
import { reportBackgroundFailure } from '@/lib/reportError';
import { StarterAppNotNeededError } from './hooks/useCanvasSessionApp';
import type { CanvasCardStarter } from '@builderforce/ide-templates/project-types';
import type { ProjectModality } from '@/lib/modality';
import styles from './styles/surfaces.module.css';

/** Kit choices share the `creating` state with the kinds above them, under this prefix. */
const KIT_CHOICE_PREFIX = 'kit:';

/**
 * The App surface before the session has an app: pick what you are making, and a real
 * project — files, a runtime, a database once there is an account — is created and stays
 * attached to this board. Asking Brain does the same thing, so the chooser says so.
 *
 * The kinds are the modality registry's, already localized. A board with no account can
 * run code in the browser. Other starters can open a local editing surface on the board.
 */
export function CanvasAppStart({ durable, onCreate, onStartProject, onStartKit }: {
  /** Whether the board has an account behind it. */
  durable: boolean;
  onCreate: (modality: ProjectModality) => Promise<void>;
  onStartProject?: (kind: CanvasCardStarter['kind'], title: string) => void;
  onStartKit: (kitId: string, title: string) => Promise<void>;
}) {
  const t = useTranslations('creationCanvas.surface.app.start');
  const router = useRouter();
  const modalities = useLocalizedModalities().filter((modality) => !modality.comingSoon && (durable || hasCodeWorkspace(modality.id)));
  const projectStarters = useCanvasProjectStarters();
  const [creating, setCreating] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const choices = [
    ...modalities.map((modality) => ({ ...modality, run: () => onCreate(modality.id) })),
    // A card starter drops its card on this board; the Model Studio starters open their own page.
    ...projectStarters.flatMap<StartChoice & { run: () => void }>((starter) => starter.kind === 'video'
      ? (onStartProject ? [{ ...starter, run: () => onStartProject(starter.kind, starter.label) }] : [])
      : [{ ...starter, run: () => router.push(starter.href) }]),
  ];

  const create = async (choice: { id: string; run: () => void | Promise<void> }) => {
    setCreating(choice.id);
    setFailed(false);
    try {
      await choice.run();
    } catch (error) {
      if (error instanceof StarterAppNotNeededError) return;
      setFailed(true);
      void reportBackgroundFailure({
        title: 'CanvasAppStartFailed',
        message: error instanceof Error ? error.message : String(error),
        level: 'warning',
        context: { choice: choice.id },
      });
    } finally {
      setCreating(null);
    }
  };

  return (
    <div className={styles.appStart} role="region" aria-label={t('title')}>
      <strong>{t('title')}</strong>
      <p>{durable ? t('body') : t('bodyLocal')}</p>
      <div className={styles.appStartKinds}>
        {choices.map((choice) => (
          <StartChoiceCard key={choice.id} choice={choice} busy={creating === choice.id} disabled={creating !== null} busyLabel={t('creating')} onChoose={() => void create(choice)} />
        ))}
      </div>
      <StarterKitPicker
        className={styles.appStartKinds}
        disabled={creating !== null}
        busyKitId={creating?.startsWith(KIT_CHOICE_PREFIX) ? creating.slice(KIT_CHOICE_PREFIX.length) : null}
        onStart={({ value, label }) => void create({ id: `${KIT_CHOICE_PREFIX}${value}`, run: () => onStartKit(value, label) })}
      />
      {failed && <p role="alert" className={styles.appStartError}>{t('failed')}</p>}
      <p className={styles.appStartHint}>{t('askBrain')}</p>
    </div>
  );
}
