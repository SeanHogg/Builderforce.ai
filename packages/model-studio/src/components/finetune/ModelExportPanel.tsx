/**
 * ModelExportPanel — export a published Evermind model to a portable artifact.
 * Moved from `frontend/src/components` (UP-G006).
 *
 * Picks one of the tenant's published models and a format (Hugging Face repo,
 * ONNX, safetensors, or GGUF), then streams the export from the server and
 * saves it through the host (`files.saveBlob`: an anchor on the web, the editor's
 * save in VS Code). The heavy model stays server-side; the engine's export subsystem
 * produces the files (no external credential). With the Hugging Face format picked,
 * the host's `slots.HuggingFacePublish` pushes the same repo bundle to the Hub with the
 * person's own token. Self-gating per the DRY rule: the panel owns its own
 * model/format/loading/empty/error states; the host only mounts it.
 */
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import { EVERMIND_EXPORT_FORMATS, type EvermindExportFormat, type PublishedEvermindModel } from '../../client';

const labelStyle: CSSProperties = { display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: 4 };
const selectStyle: CSSProperties = {
  width: '100%', background: 'var(--bg-deep)', color: 'var(--text-primary)',
  border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '8px 10px', fontSize: '0.8rem',
};

export function ModelExportPanel() {
  const host = useStudioHost();
  const { client, files, ui, slots } = host;
  const t = useStudioT('modelExport');
  const [models, setModels] = useState<PublishedEvermindModel[] | null>(null);
  const [selectedSlug, setSelectedSlug] = useState('');
  const [format, setFormat] = useState<EvermindExportFormat>('huggingface');
  const [fp16, setFp16] = useState(false);
  const task = host.usePanelTask();
  const { fail } = task;
  const { errorText } = host;
  // The file the last export produced — data the success line names, not a message slot.
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void client.listEvermindModels()
      .then((list) => {
        if (cancelled) return;
        setModels(list);
        if (list.length > 0) setSelectedSlug((s) => s || list[0]!.slug);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        // Reported, not skipped: the empty picker carries the reason in the task error line.
        setModels([]);
        fail(errorText(e) || t('error'));
      });
    return () => {
      cancelled = true;
    };
  }, [client, fail, errorText, t]);

  const fp16Supported = format === 'safetensors' || format === 'gguf';

  const run = useCallback(async () => {
    setDone(null);
    const filename = await task.run(async () => {
      const { blob, filename: name } = await client.fetchPublishedModelExport(selectedSlug, format, fp16Supported && fp16);
      await files.saveBlob(blob, name);
      return name;
    }, { failure: t('error') });
    if (filename === undefined) return;
    setDone(filename);
  }, [selectedSlug, format, fp16, fp16Supported, t, task, client, files]);

  const busy = task.busy;
  const noModels = models !== null && models.length === 0;
  const disabled = busy || !selectedSlug || noModels;
  const HubForm = slots?.HuggingFacePublish;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', lineHeight: 1.5, margin: 0 }}>{t('subtitle')}</p>

      <div>
        <label htmlFor="evermind-export-model" style={labelStyle}>{t('modelLabel')}</label>
        {noModels ? (
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{t('noModels')}</div>
        ) : (
          <ui.Select id="evermind-export-model" value={selectedSlug} onChange={(e) => setSelectedSlug(e.target.value)} disabled={models === null} style={selectStyle}>
            {models === null && <option>{t('loading')}</option>}
            {models?.map((m) => <option key={m.slug} value={m.slug}>{m.name}</option>)}
          </ui.Select>
        )}
      </div>

      {!noModels && (
        <div>
          <label htmlFor="evermind-export-format" style={labelStyle}>{t('formatLabel')}</label>
          <ui.Select id="evermind-export-format" value={format} onChange={(e) => setFormat(e.target.value as EvermindExportFormat)} style={selectStyle}>
            {EVERMIND_EXPORT_FORMATS.map((f) => (
              <option key={f.id} value={f.id}>{t(`format.${f.key}.label`)} ({f.ext})</option>
            ))}
          </ui.Select>
          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 4 }}>{t(`format.${format}.description`)}</div>
        </div>
      )}

      {!noModels && fp16Supported && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
          <input type="checkbox" checked={fp16} onChange={(e) => setFp16(e.target.checked)} />
          {t('fp16Label')}
        </label>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <ui.Button variant="primary" onClick={() => void run()} disabled={disabled} loading={busy}>
          {busy ? t('exporting') : t('export')}
        </ui.Button>
        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{t('pushNote')}</span>
      </div>

      {task.error && (
        <div role="alert" style={{ background: 'var(--bg-elevated)', borderLeft: '3px solid var(--error)', color: 'var(--error-text)', borderRadius: 'var(--radius-md)', padding: '8px 12px', fontSize: '0.78rem' }}>
          {task.error}
        </div>
      )}

      {!noModels && format === 'huggingface' && selectedSlug && HubForm && <HubForm slug={selectedSlug} fp16={fp16Supported && fp16} />}

      {done && (
        <div role="status" style={{ background: 'var(--bg-elevated)', borderLeft: '3px solid var(--success)', color: 'var(--text-primary)', borderRadius: 'var(--radius-md)', padding: '8px 12px', fontSize: '0.78rem' }}>
          {t('done', { filename: done })}
        </div>
      )}
    </div>
  );
}
