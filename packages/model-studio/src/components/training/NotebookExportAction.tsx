/**
 * The notebook executor's action: pick the extra exports (GGUF, ONNX), then create the job
 * and download its generated Kaggle/Colab notebook. The caller owns the job call and
 * reports its failure; this owns only the choices and the busy state.
 */
import { useState } from 'react';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import type { NotebookOutput } from '../../client';

const OUTPUTS: ReadonlyArray<{ id: NotebookOutput; label: string }> = [
  { id: 'gguf', label: 'notebookOutputGguf' },
  { id: 'onnx', label: 'notebookOutputOnnx' },
];

interface NotebookExportActionProps {
  disabled?: boolean;
  /** Why the action is disabled (the role sentence), shown as the button's `title`. */
  title?: string;
  /** Create the notebook job and download its notebook. Resolves when the download started. */
  onExport: (outputs: NotebookOutput[]) => Promise<void>;
}

export function NotebookExportAction({ disabled = false, title, onExport }: NotebookExportActionProps) {
  const t = useStudioT('aiTraining');
  const { Button } = useStudioHost().ui;
  const [outputs, setOutputs] = useState<NotebookOutput[]>(['gguf']);
  const [busy, setBusy] = useState(false);
  const toggle = (id: NotebookOutput, on: boolean) =>
    setOutputs((current) => (on ? [...current.filter((value) => value !== id), id] : current.filter((value) => value !== id)));
  const run = async () => {
    setBusy(true);
    try {
      await onExport(OUTPUTS.map((output) => output.id).filter((id) => outputs.includes(id)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 rounded p-2" style={{ border: '1px solid var(--border-subtle)', background: 'var(--surface-raised)' }}>
      <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>{t('notebookExplainer')}</p>
      <fieldset className="flex flex-wrap gap-3" style={{ border: 'none', padding: 0, margin: 0 }}>
        <legend className="ui-field__label mb-1">{t('notebookOutputs')}</legend>
        {OUTPUTS.map((output) => (
          <label key={output.id} className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-primary)' }}>
            <input type="checkbox" checked={outputs.includes(output.id)} onChange={(event) => toggle(output.id, event.target.checked)} />
            {t(output.label)}
          </label>
        ))}
      </fieldset>
      <Button type="button" variant="primary" size="sm" block loading={busy} disabled={disabled || busy} title={title} onClick={() => void run()}>
        {busy ? t('notebookPreparing') : t('notebookDownload')}
      </Button>
    </div>
  );
}
