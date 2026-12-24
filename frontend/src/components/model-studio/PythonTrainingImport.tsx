/**
 * Load the adapter a project's Python `training` service saved (PRD 31 §W9 phase 7) as the
 * panel's completed artifact — then the panel's existing publish / test / benchmark path
 * takes it exactly as it takes an adapter trained here. The training services are the
 * blueprint's (`builderforce.json`); the base is the save's own, else the warm-start
 * checkpoint and tokenizer chosen in the panel (parsed only when the save has none).
 * A local-only canvas (no server project) has no blueprint, so nothing renders there.
 *
 * The Model Studio's `slots.PythonTrainingImport` (moved from `components/ai-training`): it needs the
 * browser runtime's training services, so it lives with the host kit, not in the package.
 */
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { HuggingFaceTokenizerSpec } from '@seanhogg/builderforce-memory-engine';
import { useStudioHost } from '@builderforce/model-studio';
import type { BrowserLoRAArtifact } from '@builderforce/model-studio/engine';
import { Select } from '@/components/Select';
import { recordedFailure } from '@/lib/reportError';
import {
  baseFromCheckpoint,
  loadTrainingServiceArtifact,
  TrainingAdapterError,
  trainingServiceIds,
} from '@/lib/training/trainingServiceAdapter';

export interface PythonTrainingImportProps {
  projectId: string | number;
  /** The panel's warm-start base, used when the save carries none. */
  baseCheckpoint?: ArrayBuffer;
  /** The panel's warm-start tokenizer (a HuggingFaceTokenizerSpec); typed by the slot contract. */
  tokenizerSpec?: unknown;
  baseModelId: string;
  onArtifact: (artifact: BrowserLoRAArtifact, serviceId: string) => void;
}

/** The blueprint's project id (the runtime keys a save by it) and its training services. */
interface TrainingServices {
  projectId: string;
  ids: string[];
}

const SERVER_PROJECT = /^\d+$/;

export function PythonTrainingImport({ projectId, baseCheckpoint, tokenizerSpec, baseModelId, onArtifact }: PythonTrainingImportProps) {
  const t = useTranslations('aiTraining');
  // The blueprint is read over the HOST's client (its own transport), so the slot works on every host.
  const { client } = useStudioHost();
  const [services, setServices] = useState<TrainingServices | null>(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const serverProject = SERVER_PROJECT.test(String(projectId));

  useEffect(() => {
    if (!serverProject) return undefined;
    let live = true;
    client.fetchProjectBlueprint(projectId)
      .then((blueprint) => {
        if (!live) return;
        const ids = trainingServiceIds(blueprint);
        setServices({ projectId: String(blueprint?.projectId ?? projectId), ids });
        setSelected(ids[0] ?? '');
      })
      .catch((error: unknown) => {
        recordedFailure('Reading the project blueprint for the Python training import', undefined)(error);
        if (live) { setServices({ projectId: String(projectId), ids: [] }); setMessage({ ok: false, text: t('pythonTrainingBlueprintFailed') }); }
      });
    return () => { live = false; };
  }, [client, projectId, serverProject, t]);

  const load = async () => {
    if (!selected || !services) return;
    setBusy(true);
    setMessage(null);
    try {
      const spec = tokenizerSpec as HuggingFaceTokenizerSpec | undefined;
      const base = baseCheckpoint && spec ? () => baseFromCheckpoint(new Uint8Array(baseCheckpoint), spec, baseModelId) : undefined;
      const artifact = await loadTrainingServiceArtifact({ projectId: services.projectId, serviceId: selected }, base);
      onArtifact(artifact, selected);
      setMessage({ ok: true, text: t('pythonTrainingLoaded', { service: selected }) });
    } catch (error) {
      // A TrainingAdapterError is an expected, already-classified issue; anything else is a defect and is recorded.
      if (!(error instanceof TrainingAdapterError)) recordedFailure('Loading the Python training service artifact', undefined)(error);
      const text = error instanceof TrainingAdapterError ? t(`pythonTrainingIssue.${error.issue}`, { service: selected }) : t('pythonTrainingFailed');
      setMessage({ ok: false, text });
    } finally {
      setBusy(false);
    }
  };

  if (!serverProject || services === null) return null;
  return (
    <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', background: 'var(--bg-elevated)', padding: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 'var(--font-size-small)', fontWeight: 600, color: 'var(--text-primary)' }}>{t('pythonTrainingTitle')}</div>
      <p style={{ margin: 0, fontSize: 'var(--font-size-small)', color: 'var(--text-secondary)' }}>{t('pythonTrainingHint')}</p>
      {services.ids.length === 0 ? (
        <p style={{ margin: 0, fontSize: 'var(--font-size-small)', color: 'var(--text-muted)' }}>{t('pythonTrainingNone')}</p>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Select
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
            aria-label={t('pythonTrainingServiceAria')}
            style={{ minWidth: 0, flex: 1, background: 'var(--bg-deep)', color: 'var(--text-primary)', fontSize: 'var(--font-size-small)', borderRadius: 'var(--radius-md)', padding: '6px 8px', border: '1px solid var(--border-subtle)' }}
          >
            {services.ids.map((id) => <option key={id} value={id}>{id}</option>)}
          </Select>
          <button
            type="button"
            onClick={() => void load()}
            disabled={busy || !selected}
            style={{
              background: 'var(--coral-bright)', color: 'var(--text-on-accent)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)',
              padding: '6px 12px', minHeight: 32, fontSize: 'var(--font-size-small)', fontWeight: 600, opacity: busy || !selected ? 0.5 : 1,
            }}
          >
            {busy ? t('pythonTrainingLoading') : t('pythonTrainingLoad')}
          </button>
        </div>
      )}
      {message && <div role="status" style={{ fontSize: 'var(--font-size-small)', color: message.ok ? 'var(--success-text)' : 'var(--warning-text)', overflowWrap: 'anywhere' }}>{message.text}</div>}
    </div>
  );
}
